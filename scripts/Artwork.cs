using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

class Artwork {
  const int W=1600,H=380,Step=4;
  static double Height(double x,double y) {
    double wx=x+18*Math.Sin(y/64)+8*Math.Sin((x+y)/37);
    double wy=y+17*Math.Sin(x/107)+10*Math.Cos(x/61);
    double h=0;
    double[,] hills={{-85,5,240,115,300},{200,275,235,140,350},{425,-45,200,125,350},{735,315,200,160,275},{995,108,230,150,460},{1335,-40,200,150,300},{1515,343,245,155,410}};
    for(int i=0;i<hills.GetLength(0);i++) {
      double a=(wx-hills[i,0])/hills[i,2],b=(wy-hills[i,1])/hills[i,3];
      h+=hills[i,4]*Math.Exp(-(a*a+b*b)/1.35);
    }
    return h+10*Math.Sin(x/74+y/89)+5*Math.Cos(y/37-x/57);
  }
  static PointF Cut(double level,double a,double b,float x,float y,float dx,float dy) {
    float v=(float)((level-a)/(b-a)); return new PointF(x+v*dx,y+v*dy);
  }
  static Color Mix(Color a,Color b,double t) {
    t=Math.Max(0,Math.Min(1,t));return Color.FromArgb((int)(a.R+(b.R-a.R)*t),(int)(a.G+(b.G-a.G)*t),(int)(a.B+(b.B-a.B)*t));
  }
  static void Main(string[] args) {
    using(var map=new Bitmap(W,H,PixelFormat.Format24bppRgb)){
      int nx=W/Step+1,ny=H/Step+1;double[,] z=new double[nx,ny];
      for(int j=0;j<ny;j++)for(int i=0;i<nx;i++)z[i,j]=Height(i*Step,j*Step);
      var bd=map.LockBits(new Rectangle(0,0,W,H),ImageLockMode.WriteOnly,map.PixelFormat);
      byte[] bytes=new byte[bd.Stride*H];var rng=new Random(124);
      var lo=Color.FromArgb(241,241,251);var hi=Color.FromArgb(185,183,218);
      for(int y=0;y<H;y++)for(int x=0;x<W;x++){
        int i=x/Step,j=y/Step;
        double fx=(x%Step)/(double)Step,fy=(y%Step)/(double)Step;
        double v=(z[i,j]*(1-fx)+z[i+1,j]*fx)*(1-fy)+(z[i,j+1]*(1-fx)+z[i+1,j+1]*fx)*fy;
        double slope=(z[i+1,j]-z[i,j]+z[i,j+1]-z[i,j])/Step;
        var c=Mix(lo,hi,(v-60)/650+slope*.105+rng.NextDouble()*.030);int k=y*bd.Stride+3*x;
        bytes[k]=c.B;bytes[k+1]=c.G;bytes[k+2]=c.R;
      }
      Marshal.Copy(bytes,0,bd.Scan0,bytes.Length);map.UnlockBits(bd);
      using(var g=Graphics.FromImage(map)){
        g.SmoothingMode=SmoothingMode.AntiAlias;g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        for(int level=60;level<600;level+=10){
          using(var pen=new Pen(level%50==0?Color.FromArgb(160,117,111,165):Color.FromArgb(105,138,132,178),level%50==0?1.7f:1f)){
            for(int j=0;j<ny-1;j++)for(int i=0;i<nx-1;i++){
              double a=z[i,j],b=z[i+1,j],c=z[i+1,j+1],d=z[i,j+1];if(Math.Min(Math.Min(a,b),Math.Min(c,d))>level||Math.Max(Math.Max(a,b),Math.Max(c,d))<level)continue;
              float x=i*Step,y=j*Step; var points=new PointF[4];int n=0;
              if((a>=level)!=(b>=level))points[n++]=Cut(level,a,b,x,y,Step,0);
              if((b>=level)!=(c>=level))points[n++]=Cut(level,b,c,x+Step,y,0,Step);
              if((c>=level)!=(d>=level))points[n++]=Cut(level,c,d,x+Step,y+Step,-Step,0);
              if((d>=level)!=(a>=level))points[n++]=Cut(level,d,a,x,y+Step,0,-Step);
              if(n>=2)g.DrawLine(pen,points[0],points[1]);if(n==4)g.DrawLine(pen,points[2],points[3]);
            }
          }
        }
        using(var grid=new Pen(Color.FromArgb(48,102,98,151),1))for(int i=40;i<W;i+=100)for(int j=40;j<H;j+=100){g.DrawLine(grid,i-4,j,i+4,j);g.DrawLine(grid,i,j-4,i,j+4);}
        var purple=Color.FromArgb(79,68,146);
        var route=new GraphicsPath();route.AddBeziers(new PointF[]{new PointF(270,245),new PointF(352,217),new PointF(389,283),new PointF(508,239),new PointF(589,217),new PointF(571,164),new PointF(682,156),new PointF(770,151),new PointF(815,209),new PointF(899,173),new PointF(953,150),new PointF(1026,89),new PointF(1100,103)});
        using(var halo=new Pen(Color.FromArgb(225,244,243,252),8))g.DrawPath(halo,route);
        using(var line=new Pen(purple,3.5f)){line.DashPattern=new float[]{3.3f,2};g.DrawPath(line,route);}
        using(var ink=new SolidBrush(purple))using(var font=new Font("Microsoft YaHei UI",16,FontStyle.Bold,GraphicsUnit.Pixel)){
          foreach(var p in new[]{new Point(270,245),new Point(1100,103)}){g.FillEllipse(Brushes.White,p.X-10,p.Y-10,20,20);g.FillEllipse(ink,p.X-6,p.Y-6,12,12);}
          g.DrawString("林道入口",font,ink,226,264);g.DrawString("北山脊",font,ink,1109,74);
          g.DrawString("N",font,ink,1523,25);g.FillPolygon(ink,new[]{new Point(1531,49),new Point(1523,78),new Point(1531,73)});g.FillPolygon(Brushes.White,new[]{new Point(1531,49),new Point(1539,78),new Point(1531,73)});
          g.DrawString("0                 500 m",font,ink,41,324);g.FillRectangle(ink,46,353,69,4);g.FillRectangle(Brushes.White,115,353,68,4);
        }
      }
      map.Save(args[0],ImageFormat.Png);
    }
    using(var icon=new Bitmap(64,64))using(var g=Graphics.FromImage(icon)) {
      g.SmoothingMode=SmoothingMode.AntiAlias;g.Clear(Color.Transparent);
      var box=new GraphicsPath();box.AddArc(1,1,18,18,180,90);box.AddArc(45,1,18,18,270,90);box.AddArc(45,45,18,18,0,90);box.AddArc(1,45,18,18,90,90);box.CloseFigure();
      using(var fill=new SolidBrush(Color.FromArgb(92,81,158)))g.FillPath(fill,box);
      g.FillPolygon(Brushes.White,new[]{new Point(14,17),new Point(31,23),new Point(31,49),new Point(14,42)});
      g.FillPolygon(Brushes.Lavender,new[]{new Point(34,23),new Point(51,14),new Point(51,40),new Point(34,49)});
      using(var ms=new MemoryStream()){icon.Save(ms,ImageFormat.Png);byte[] png=ms.ToArray();using(var wr=new BinaryWriter(File.Create(args[1]))){wr.Write((short)0);wr.Write((short)1);wr.Write((short)1);wr.Write((byte)64);wr.Write((byte)64);wr.Write((byte)0);wr.Write((byte)0);wr.Write((short)1);wr.Write((short)32);wr.Write(png.Length);wr.Write(22);wr.Write(png);}}
    }
  }
}
