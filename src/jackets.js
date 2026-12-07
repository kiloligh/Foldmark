// Screen-printed jacket artwork. All coordinates are in the same 300 × 215 print area.
export const jacketInks=[
  {paper:'#763c51',type:'#fff0d9',ink:'#f1af94',shade:'#452d44'},
  {paper:'#dce4ab',type:'#1c3a37',ink:'#2e6159',shade:'#93ab78'},
  {paper:'#294a8b',type:'#fff3d9',ink:'#f5c976',shade:'#8daace'},
  {paper:'#db7555',type:'#271e29',ink:'#ffe4b4',shade:'#843d43'},
  {paper:'#28675f',type:'#fff4d0',ink:'#c0d7ab',shade:'#164b48'},
  {paper:'#a79bcd',type:'#332c49',ink:'#4a415d',shade:'#d6cbe5'}
];
export function paintJacket(canvas,slot,title){
  const w=600,h=430;canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');if(!ctx)return;
  ctx.scale(2,2);
  const {ink,shade,paper}=jacketInks[slot%jacketInks.length];
  let seed=0;for(const char of title)seed=(Math.imul(seed,31)+char.codePointAt(0))>>>0;
  const shift=seed%18;
  ctx.lineCap='butt';ctx.lineJoin='round';ctx.strokeStyle=ink;ctx.fillStyle=ink;
  const disk=(x,y,r,color)=>{ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();};
  switch(slot%4){
    case 0:{
      // Staggered grooves form two overlapping record-like impressions.
      for(const [cx,cy,max,color] of [[75-shift,198,131,shade],[195+shift,122,104,ink]]){
        for(let r=max;r>10;r-=5.2){ctx.beginPath();ctx.ellipse(cx,cy,r,r*.86,-.49,0,Math.PI*2);ctx.lineWidth=2.2;ctx.strokeStyle=color;ctx.stroke();}
      }
      break;
    }
    case 1:{
      // Alternating quarter-turns of a single ruled band.
      const size=70;
      for(let y=0;y<4;y++)for(let x=0;x<5;x++){
        ctx.save();ctx.translate(x*size-17,y*size+6);
        ctx.beginPath();ctx.rect(0,0,size,size);ctx.clip();
        const flip=(x+y)%2;ctx.strokeStyle=flip?ink:shade;ctx.lineWidth=3.4;
        for(let r=7;r<99;r+=7){ctx.beginPath();ctx.arc(flip?size:0,(x%2)*size,r,0,Math.PI*2);ctx.stroke();}
        ctx.restore();
      }break;
    }
    case 2:{
      disk(220-shift,60,41,ink);
      for(let i=0;i<26;i++){
        const y=76+i*5.7;ctx.beginPath();ctx.moveTo(-8,y+44);
        ctx.bezierCurveTo(57,y+47,78,y-46,153,y+1);
        ctx.bezierCurveTo(205,y+33,241,y-17,311,y-43);
        ctx.lineWidth=2.15;ctx.strokeStyle=shade;ctx.stroke();
      }break;
    }
    case 3:{
      for(let i=0;i<5;i++){
        const x=-105+i*65+shift;
        ctx.fillStyle=i%2?ink:shade;ctx.beginPath();ctx.moveTo(x,209);ctx.lineTo(x+98,20);ctx.lineTo(x+139,10);ctx.lineTo(x+45,215);ctx.closePath();ctx.fill();
        ctx.strokeStyle=paper;ctx.lineWidth=1.15;
        for(let j=0;j<8;j++){ctx.beginPath();ctx.moveTo(x+3+j*4.5,216);ctx.lineTo(x+100+j*4.5,18);ctx.stroke();}
      }break;
    }
  }
}
