using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Linq;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Foldmark {
  static class Program {
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool SetDllDirectory(string path);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [STAThread] static void Main(string[] args) {
      try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) {}
      SetDllDirectory(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"runtime"));
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      Application.Run(new Reader(args.FirstOrDefault()));
    }
  }
  sealed class Reader : Form {
    readonly string home=AppDomain.CurrentDomain.BaseDirectory;
    readonly string data=Environment.GetEnvironmentVariable("FOLDMARK_PROFILE") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Foldmark");
    readonly JavaScriptSerializer json=new JavaScriptSerializer { MaxJsonLength=128*1024*1024 };
    readonly WebView2 web=new WebView2();
    readonly string initial;
    Dictionary<string,object> prefs=new Dictionary<string,object>();
    string root, active, encodingLabel="UTF-8", newline="\n", revision="", releaseStage="";
    Encoding encoding=new UTF8Encoding(false,true);
    bool canClose, closing, ready;
    FileSystemWatcher watcher;
    static readonly HashSet<string> extensions=new HashSet<string>(new[]{".md",".markdown",".mdown",".mkd"},StringComparer.OrdinalIgnoreCase);
    static bool IsMd(string p) { return !String.IsNullOrEmpty(p) && extensions.Contains(Path.GetExtension(p)); }
    static bool IsPdf(string path) { return String.Equals(Path.GetExtension(path),".pdf",StringComparison.OrdinalIgnoreCase); }
    static bool IsText(string path) { return IsMd(path)||String.Equals(Path.GetExtension(path),".txt",StringComparison.OrdinalIgnoreCase); }
    static bool IsDocument(string path) { return IsText(path)||IsPdf(path); }
    const string OpenFilter="支持的文稿|*.md;*.markdown;*.mdown;*.mkd;*.txt;*.pdf|Markdown|*.md;*.markdown;*.mdown;*.mkd|纯文本|*.txt|PDF|*.pdf";
    string pdfUrl;
    static string PdfRevision(string path) {
      var info=new FileInfo(path);return info.Length+"-"+info.LastWriteTimeUtc.Ticks;
    }
    static string Str(Dictionary<string,object> obj,string k,string d="") {object v; return obj.TryGetValue(k,out v)&&v!=null? v.ToString():d;}
    public Reader(string input) {
      initial=input;
      Directory.CreateDirectory(data);
      try { prefs=json.Deserialize<Dictionary<string,object>>(File.ReadAllText(Path.Combine(data,"settings.json"))) ?? prefs; } catch {}
      root=Str(prefs,"root"); if(!Directory.Exists(root))root=Path.Combine(home,"我的文稿");
      Directory.CreateDirectory(root);
      Text="折页 Foldmark"; Size=new Size(1320,870); MinimumSize=new Size(630,460); StartPosition=FormStartPosition.CenterScreen;
      var area=Screen.PrimaryScreen.WorkingArea; Size=new Size(Math.Min(Width,area.Width),Math.Min(Height,area.Height));
      try { Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch {}
      web.Dock=DockStyle.Fill; Controls.Add(web);
      Shown+=async delegate { await StartWeb(); };
      FormClosing+=(s,e)=>{ if(!canClose && ready) { e.Cancel=true; if(!closing){closing=true; Send(new {evt="closeRequest"});} } };
      Activated+=(s,e)=>{ if(ready)Send(new {evt="focus"}); };
    }
    async Task CleanupUpdate() {
      string stage=Environment.GetEnvironmentVariable("FOLDMARK_CLEANUP");
      if(String.IsNullOrEmpty(stage))return;
      string full=Path.GetFullPath(stage);
      if(!String.Equals(Path.GetDirectoryName(full).TrimEnd('\\'),Path.GetTempPath().TrimEnd('\\'),StringComparison.OrdinalIgnoreCase) ||
         !Path.GetFileName(full).StartsWith("foldmark-update-",StringComparison.Ordinal) ||
         !File.Exists(Path.Combine(full,"plan.json")) || !File.Exists(Path.Combine(full,"update.cjs")))return;
      await Task.Delay(1500);
      try { Directory.Delete(full,true); } catch(IOException) {} catch(UnauthorizedAccessException) {}
    }
    void Persist() {
      prefs["root"]=root; prefs["last"]=active;
      Put(Path.Combine(data,"settings.json"),new UTF8Encoding(false).GetBytes(json.Serialize(prefs)));
    }
    static void Put(string path,byte[] bytes) {
      string tmp=Path.Combine(Path.GetDirectoryName(path),".foldmark-"+Guid.NewGuid().ToString("N")+".tmp");
      try { File.WriteAllBytes(tmp,bytes); if(File.Exists(path)) File.Replace(tmp,path,null); else File.Move(tmp,path); }
      finally { if(File.Exists(tmp))File.Delete(tmp); }
    }
    async Task StartWeb() {
      try {
        var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(data,"WebView"),null);
        await web.EnsureCoreWebView2Async(env);
        var core=web.CoreWebView2;
        core.Settings.AreDevToolsEnabled=false; core.Settings.AreBrowserAcceleratorKeysEnabled=false; core.Settings.IsStatusBarEnabled=false;
        core.Settings.IsZoomControlEnabled=false;
        core.SetVirtualHostNameToFolderMapping("foldmark.local",Path.Combine(home,"app"),CoreWebView2HostResourceAccessKind.DenyCors);
        core.NavigationStarting+=(s,e)=>{ if(e.Uri!="https://foldmark.local/index.html")e.Cancel=true; };
        core.NewWindowRequested+=(s,e)=>{ e.Handled=true; };
        core.PermissionRequested+=(s,e)=>{ e.State=CoreWebView2PermissionState.Deny; };
        core.AddWebResourceRequestedFilter("https://pdf.foldmark.local/*",CoreWebView2WebResourceContext.All);
        core.AddWebResourceRequestedFilter("https://media.foldmark.local/*",CoreWebView2WebResourceContext.All);
        core.WebResourceRequested+=(s,e)=>{
          try {
            if(new Uri(e.Request.Uri).Host=="pdf.foldmark.local") {
              if(!IsPdf(active)||e.Request.Uri!=pdfUrl)throw new IOException();
              var stream=new FileStream(active,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete);
              e.Response=env.CreateWebResourceResponse(stream,200,"OK","Content-Type: application/pdf\r\nContent-Length: "+stream.Length+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
              return;
            }
            string rel=System.Web.HttpUtility.ParseQueryString(new Uri(e.Request.Uri).Query)["path"];
            string file=RelativeFile(active==null?root:Path.GetDirectoryName(active),rel);
            var types=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase){{".png","image/png"},{".jpg","image/jpeg"},{".jpeg","image/jpeg"},{".gif","image/gif"},{".webp","image/webp"},{".bmp","image/bmp"},{".svg","image/svg+xml"},{".avif","image/avif"}};
            string mime; if(!types.TryGetValue(Path.GetExtension(file),out mime))throw new IOException();
            e.Response=env.CreateWebResourceResponse(new MemoryStream(File.ReadAllBytes(file)),200,"OK","Content-Type: "+mime+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
          } catch {e.Response=env.CreateWebResourceResponse(null,404,"Not Found","");}
        };
        core.WebMessageReceived+=Message;
        core.Navigate("https://foldmark.local/index.html");
        await CleanupUpdate();
      } catch(Exception ex) {MessageBox.Show("无法启动阅读界面。\n"+ex.Message,"折页",MessageBoxButtons.OK,MessageBoxIcon.Error); canClose=true; Close();}
    }
    string RelativeFile(string folder,string rel) {
      if(String.IsNullOrEmpty(rel)||Path.IsPathRooted(rel)||rel.IndexOf(':')>=0)throw new IOException("请选择工作区中的相对路径。");
      string result=Path.GetFullPath(Path.Combine(folder,rel.Replace('/',Path.DirectorySeparatorChar)));
      string boundary=root.TrimEnd('\\')+"\\";
      if(!result.StartsWith(boundary,StringComparison.OrdinalIgnoreCase))throw new IOException("该路径位于文稿目录之外。");
      string current=root;
      foreach(string part in result.Substring(boundary.Length).Split('\\')) {
        current=Path.Combine(current,part);
        if((Directory.Exists(current)||File.Exists(current))&&(File.GetAttributes(current)&FileAttributes.ReparsePoint)!=0)throw new IOException("此路径包含重定向目录。");
      }
      return result;
    }
    void Send(object o) {if(!IsDisposed && web.CoreWebView2!=null)web.CoreWebView2.PostWebMessageAsJson(json.Serialize(o));}
    static string Hash(byte[] b) { using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(b)).Replace("-",""); }
    object Workspace() {
      var files=new List<string>(); var dirs=new Stack<string>(); dirs.Push(root);
      while(dirs.Count>0 && files.Count<5000) {
        string dir=dirs.Pop();
        try {
          foreach(var f in Directory.EnumerateFiles(dir).Where(IsDocument)) {
            if((File.GetAttributes(f)&(FileAttributes.Hidden|FileAttributes.ReparsePoint))!=0)continue;
            files.Add(f.Substring(root.TrimEnd('\\').Length+1).Replace('\\','/')); if(files.Count>=5000)break;
          }
          foreach(string d in Directory.EnumerateDirectories(dir)) {
            string n=Path.GetFileName(d);
            if(n.StartsWith(".")||n=="node_modules"||(File.GetAttributes(d)&(FileAttributes.Hidden|FileAttributes.ReparsePoint))!=0)continue;
            dirs.Push(d);
          }
        } catch(UnauthorizedAccessException) {} catch(DirectoryNotFoundException) {}
      }
      files.Sort(StringComparer.CurrentCultureIgnoreCase);
      return new {path=root,name=Path.GetFileName(root.TrimEnd('\\')),files=files};
    }
    void AdoptDirectory(string p) {
      if(!p.StartsWith(root.TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase))root=Path.GetDirectoryName(p);
    }
    static string ReadShelfTitle(string path,Encoding encoding) {
      using(var stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
      using(var reader=new StreamReader(stream,encoding,true,1024)) {
        var chars=new char[2048];int n=reader.ReadBlock(chars,0,chars.Length);
        string prefix=new string(chars,0,n);
        foreach(string line in prefix.Split('\n')) {
          string first=line.Trim();
          if(first.Length==0)continue;
          if(first.StartsWith("# ")||first.StartsWith("#\t"))return System.Text.RegularExpressions.Regex.Replace(first.Substring(2).Trim(),@"\s+#+$","");
          break;
        }
      }
      return "";
    }
    Task<Dictionary<string,string>> ShelfTitles(IEnumerable<string> names) {
      var paths=new Dictionary<string,string>();
      foreach(string name in names.Take(64)) {
        if(!IsMd(name))continue;
        try{paths[name]=RelativeFile(root,name);}catch(IOException){}
      }
      return Task.Run(()=>{
        var found=new Dictionary<string,string>();
        foreach(var pair in paths)try {
          string title;
          try {title=ReadShelfTitle(pair.Value,new UTF8Encoding(false,true));}
          catch(DecoderFallbackException){title=ReadShelfTitle(pair.Value,Encoding.GetEncoding(54936));}
          if(title.Length>0)found[pair.Key]=title;
        }catch(IOException){}catch(UnauthorizedAccessException){}
        return found;
      });
    }
    void WatchDocument() {
      if(watcher!=null){watcher.Dispose();watcher=null;}
      if(active==null)return;
      watcher=new FileSystemWatcher(Path.GetDirectoryName(active),Path.GetFileName(active));
      watcher.SynchronizingObject=this;
      watcher.NotifyFilter=NotifyFilters.FileName|NotifyFilters.LastWrite|NotifyFilters.Size;
      FileSystemEventHandler notify=(s,e)=>{if(ready)Send(new {evt="focus"});};
      watcher.Changed+=notify;watcher.Deleted+=notify;watcher.Created+=notify;
      watcher.Renamed+=(s,e)=>{if(ready)Send(new {evt="focus"});};
      watcher.EnableRaisingEvents=true;
    }
    object OpenDoc(string p) {
      if(!IsDocument(p))throw new IOException("请选择 Markdown、TXT 或 PDF 文稿。");
      p=Path.GetFullPath(p);
      if(IsPdf(p)) {
        using(var stream=File.Open(p,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)) {
          byte[] prefix=new byte[1024];int size=stream.Read(prefix,0,prefix.Length);
          if(!Encoding.ASCII.GetString(prefix,0,size).Contains("%PDF-"))throw new IOException("此文件缺少 PDF 文件头，请检查原文件。");
        }
        string stamp=PdfRevision(p);
        AdoptDirectory(p);active=p;revision=stamp;pdfUrl="https://pdf.foldmark.local/"+Guid.NewGuid().ToString("N")+"/document.pdf";
        Persist();WatchDocument();
        return new {path=p,name=Path.GetFileName(p),text="",revision=revision,encoding="PDF",pdfUrl=pdfUrl};
      }
      if(new FileInfo(p).Length>16*1024*1024)throw new IOException("此文档超过 16 MB，暂时无法编辑。");
      byte[] bytes=File.ReadAllBytes(p); Encoding enc=new UTF8Encoding(false,true);int skip=0; string label="UTF-8";
      if(bytes.Take(3).SequenceEqual(new byte[]{239,187,191})){enc=new UTF8Encoding(true,true);skip=3;label="UTF-8 BOM";}
      else if(bytes.Take(2).SequenceEqual(new byte[]{255,254})){enc=Encoding.Unicode;skip=2;label="UTF-16 LE";}
      else if(bytes.Take(2).SequenceEqual(new byte[]{254,255})){enc=Encoding.BigEndianUnicode;skip=2;label="UTF-16 BE";}
      string content;
      try {content=enc.GetString(bytes,skip,bytes.Length-skip);} catch(DecoderFallbackException){enc=Encoding.GetEncoding(54936,EncoderFallback.ExceptionFallback,DecoderFallback.ExceptionFallback);content=enc.GetString(bytes);label="GB18030";}
      AdoptDirectory(p); active=p; encoding=enc; encodingLabel=label; newline=content.Contains("\r\n")?"\r\n":"\n";revision=Hash(bytes); Persist();
      WatchDocument();return new {path=p,name=Path.GetFileName(p),text=content.Replace("\r\n","\n").Replace('\r','\n'),revision=revision,encoding=label};
    }
    object Blank() { active=null;revision="";encoding=new UTF8Encoding(false,true);encodingLabel="UTF-8";newline="\n";WatchDocument();Persist();return new {path="",name="未命名.md",text="",revision="",encoding=encodingLabel}; }
    object SaveDoc(string text,bool saveAs) {
      if(IsPdf(active))throw new IOException("PDF 以只读方式打开。");
      string path=active;
      if(saveAs||path==null)using(var dlg=new SaveFileDialog{Filter="Markdown 文档|*.md;*.markdown;*.mdown;*.mkd|纯文本|*.txt",FilterIndex=active!=null&&!IsMd(active)?2:1,DefaultExt="md",FileName=active==null?"未命名.md":Path.GetFileName(active),InitialDirectory=active==null?root:Path.GetDirectoryName(active)}) {
        if(dlg.ShowDialog(this)!=DialogResult.OK)return null;path=dlg.FileName;
      }
      if(!IsText(path))throw new IOException("请选择 Markdown 或 TXT 文件名保存。");
      byte[] bytes=encoding.GetPreamble().Concat(encoding.GetBytes(text.Replace("\n",newline))).ToArray();
      if(bytes.LongLength>16*1024*1024)throw new IOException("此文稿已超过 16 MB。");
      string lockPath=path+".foldmark.lock";
      using(var fileLock=new FileStream(lockPath,FileMode.CreateNew,FileAccess.Write,FileShare.None,1,FileOptions.DeleteOnClose)){
        if(String.Equals(path,active,StringComparison.OrdinalIgnoreCase) && (!File.Exists(path)||Hash(File.ReadAllBytes(path))!=revision))
          throw new IOException("磁盘上的文件已更改。请先另存为以保留当前编辑，或重新打开磁盘版本。");
        Put(path,bytes);
      }
      active=path;revision=Hash(bytes);AdoptDirectory(path);Persist();WatchDocument();
      return new {path=active,name=Path.GetFileName(active),revision=revision,encoding=encodingLabel};
    }
    void Visit(string link) {Uri u;if(Uri.TryCreate(link,UriKind.Absolute,out u)&&(u.Scheme=="https"||u.Scheme=="http"))Process.Start(new ProcessStartInfo(u.AbsoluteUri){UseShellExecute=true});}
    async Task<object> Updater(string mode,string repo) {
      var info=new ProcessStartInfo(Path.Combine(home,"runtime","node.exe"),"\""+Path.Combine(home,"runtime","update.cjs")+"\" "+mode) {
        WorkingDirectory=home,UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
      };
      info.EnvironmentVariables["FOLDMARK_REPO"]=repo;
      using(var proc=Process.Start(info)){
        var output=proc.StandardOutput.ReadToEndAsync(); var error=proc.StandardError.ReadToEndAsync();
        await Task.WhenAll(output,error);proc.WaitForExit();
        if(proc.ExitCode!=0)throw new IOException(error.Result.Trim());
        var result=json.Deserialize<Dictionary<string,object>>(output.Result);if(mode=="stage")releaseStage=Str(result,"stage");return result;
      }
    }
    async void Message(object sender,CoreWebView2WebMessageReceivedEventArgs e) {
      if(e.Source!="https://foldmark.local/index.html")return;
      string id="";
      try {
        var m=json.Deserialize<Dictionary<string,object>>(e.WebMessageAsJson); id=Str(m,"id");string op=Str(m,"op");object val=null;
        switch(op) {
          case "start":
            string last=initial ?? Str(prefs,"last");
            bool reopenBlank=initial==null && prefs.ContainsKey("last") && String.IsNullOrEmpty(last);
            if(reopenBlank)last=null;
            else if(!File.Exists(last)||!IsDocument(last))last=Directory.EnumerateFiles(root).Where(IsDocument).OrderBy(p=>Path.GetFileName(p)=="山径观察手记.md"?0:1).FirstOrDefault();
            object doc;string openError="";
            try {doc=last==null?Blank():OpenDoc(last);}
            catch(IOException ex){openError=ex.Message;doc=Blank();}
            catch(UnauthorizedAccessException ex){openError=ex.Message;doc=Blank();}
            ready=true;
            string errorLog=Path.Combine(data,"update-error.txt"),updateError="";
            if(File.Exists(errorLog)){updateError=File.ReadAllText(errorLog);File.Delete(errorLog);}
            val=new {workspace=Workspace(),doc=doc,openRequested=openError==""&&!String.IsNullOrEmpty(initial)&&File.Exists(initial)&&IsDocument(initial),openError=openError,repo=Str(prefs,"repo"),version="1.3.0",home=home,updateError=updateError};break;
          case "folder":
            using(var dlg=new FolderBrowserDialog {Description="选择文稿工作区",SelectedPath=root,ShowNewFolderButton=true}) {
              if(dlg.ShowDialog(this)==DialogResult.OK){root=dlg.SelectedPath; Persist();val=Workspace();}
            } break;
          case "workspace": val=Workspace();break;
          case "shelfTitles":
            object names;var list=m.TryGetValue("files",out names)?names as IEnumerable:null;
            val=await ShelfTitles(list==null?Enumerable.Empty<string>():list.OfType<string>());break;
          case "new":val=Blank();break;
          case "open":
            using(var dlg=new OpenFileDialog {Filter=OpenFilter,InitialDirectory=root}){if(dlg.ShowDialog(this)==DialogResult.OK)val=OpenDoc(dlg.FileName);}break;
          case "select":val=OpenDoc(RelativeFile(root,Str(m,"file")));break;
          case "link":val=OpenDoc(RelativeFile(active==null?root:Path.GetDirectoryName(active),Str(m,"file")));break;
          case "drop":
            var dropped=e.AdditionalObjects.OfType<CoreWebView2File>().FirstOrDefault();
            if(dropped!=null)val=OpenDoc(dropped.Path);break;
          case "save":val=SaveDoc(Str(m,"text"),Str(m,"as")=="true");break;
          case "changed": val=active!=null && (!File.Exists(active)||(IsPdf(active)?PdfRevision(active):Hash(File.ReadAllBytes(active)))!=revision);break;
          case "reload":if(active!=null)val=OpenDoc(active);break;
          case "dirtyDialog":
            var result=MessageBox.Show(this,"是否保存对「"+(active==null?"未命名.md":Path.GetFileName(active))+"」的修改？","折页",MessageBoxButtons.YesNoCancel,MessageBoxIcon.Question);
            val=result==DialogResult.Yes?"save":result==DialogResult.No?"discard":"cancel";break;
          case "title":Text=Str(m,"name")+"  ·  折页 Foldmark";break;
          case "copy":Clipboard.SetText(Str(m,"text"));break;
          case "external":Visit(Str(m,"url"));break;
          case "print":web.CoreWebView2.ShowPrintUI(CoreWebView2PrintDialogKind.Browser);break;
          case "mcp":val=new {mcpServers=new {foldmark=new {command=Path.Combine(home,"runtime","node.exe"),args=new[]{Path.Combine(home,"runtime","mcp.cjs"),"--workspace",root}}}};break;
          case "repo":prefs["repo"]=Str(m,"value");Persist();break;
          case "check":case "stage":val=await Updater(op,Str(prefs,"repo"));break;
          case "install":
            if(String.IsNullOrEmpty(releaseStage))throw new IOException("请先下载更新。");
            var pi=new ProcessStartInfo(Path.Combine(releaseStage,"node.exe"),"\""+Path.Combine(releaseStage,"update.cjs")+"\" apply "+Process.GetCurrentProcess().Id) {UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=home};
            pi.EnvironmentVariables["FOLDMARK_STAGE"]=releaseStage;Process.Start(pi);canClose=true;BeginInvoke((Action)Close);break;
          case "close":canClose=true;BeginInvoke((Action)Close);break;
          case "cancelClose":closing=false;break;
          default:throw new InvalidOperationException("未知操作。");
        }
        Send(new {id=id,value=val});
      } catch(Exception ex){Send(new {id=id,error=ex.Message});}
    }
  }
}
