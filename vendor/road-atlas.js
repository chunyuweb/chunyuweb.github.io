// A moving stipple print. Each layer completes a lap in the same time.
// Peaks, coast, dunes, savanna, tropical forest, terraces, fields, cool forest.
(async () => {
  const canvas=document.getElementById('road-atlas');
  const pause=document.getElementById('road-play');
  if(!canvas || !pause) return;
  const screen=canvas.getContext('2d');
  if(!screen) return;
  pause.disabled=true;
  const {sin,cos,abs,floor,ceil,max,min,PI}=Math;
  const W=940, H=260, TAU=2*PI, N=8, lap=N*1500, duration=N*15, anchor=.39;
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=(a,b,x)=>{
    const t=min(1,max(0,(x-a)/(b-a)));
    return t*t*(3-2*t);
  };
  const mod=(x,n)=>x-n*floor(x/n);
  const distance=(x,n)=>mod(x+n/2,n)-n/2;
  function weights(u) {
    const w=[];
    for(let i=0;i<N;i++)w.push(1-smooth(.10,.90,abs(distance(u-i,N))));
    return w;
  }
  function palette(w,colors,opacity=1){
    const rgb=[0,0,0];
    for(let i=0;i<N;i++)if(w[i]>0){
      const c=colors[i];
      rgb[0]+=(c>>16)*w[i];rgb[1]+=((c>>8)&255)*w[i];rgb[2]+=(c&255)*w[i];
    }
    return 'rgba('+rgb.map(Math.round).join(',')+','+opacity+')';
  }
  let seed=92831;
  function rand(a=0,b=1) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return mix(a,b,seed/4294967296);
  }
  const slope=x=>215+6.4*sin(x*TAU/1500+.75)+4.5*sin(x*TAU/750-.62)+3.1*sin(x*TAU/500);
  const period=(u,n)=>u*n*TAU/N;
  const grass=[0x57817a,0xc7924d,0xbf682f,0xa97b2d,0x277c4c,0x719a4c,0xc59235,0x407568];
  const air=[0x527689,0x438998,0xc08040,0xa5813e,0x508a75,0x518a86,0x9d7d46,0x426a72];
  const farHill=[0x86a4b4,0x9bc8d3,0xdf9755,0xc7a155,0x77ae96,0x74a8aa,0xa7ae77,0x79a19d];
  const view=W;
  let ctx=screen,px=1;
  function point(x,y,r){
    ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,TAU);
  }
  // Glints have a bright paper centre and a thin rim of reflected colour.
  // Collect the small marks into three paths rather than using blur filters.
  function highlights(){
    const gold=new Path2D(),ice=new Path2D(),white=new Path2D();
    function dot(path,x,y,r){
      path.moveTo(x+r,y);path.arc(x,y,r,0,TAU);
    }
    function catchLight(x,y,r,warm,water=false){
      if(r<.42)return;
      const rim=warm?gold:ice;
      dot(rim,x,y,r);
      dot(white,x,y,.67*r);
      if(water){
        // Foreshortening breaks long reflections into short runs of dots.
        dot(rim,x-1.48*r,y+.16*r,.54*r);
        dot(rim,x+1.76*r,y-.13*r,.42*r);
        dot(white,x-1.48*r,y+.16*r,.32*r);
      }
    }
    function draw(){
      ctx.fillStyle='#ffbd36ef';ctx.fill(gold);
      ctx.fillStyle='#a2ccdfed';ctx.fill(ice);
      ctx.fillStyle='#fffefa';ctx.fill(white);
    }
    return {catchLight,draw};
  }
  // Point samples are generated only once. A group of particles can be
  // drawn as one path without connecting individual marks.
  function cloud(){
    const batches=new Map();
    function dot(x,y,r,color,drift=0){
      if(r<.08)return;
      if(drift){
        (draw.loose??=[]).push([x,y,r,color,drift]);
        return;
      }
      let batch=batches.get(color);
      if(!batch)batches.set(color,batch=[]);
      batch.push(x,y,r);
    }
    function trace(x0,y0,x1,y1,c,r=1,step=2.6,spread=.3,bend=0){
      const n=max(1,ceil(Math.hypot(x1-x0,y1-y0)/step));
      for(let i=0;i<n;i++){
        const t=i/n;
        dot(mix(x0,x1,t)+rand(-spread,spread),
          mix(y0,y1,t)+4*t*(1-t)*bend+rand(-spread,spread),r*rand(.68,1.22),c);
      }
    }
    function draw(){
      for(const [ink,batch] of batches){
        ctx.fillStyle=ink;ctx.beginPath();
        for(let i=0;i<batch.length;i+=3)point(batch[i],batch[i+1],batch[i+2]);
        ctx.fill();
      }
    }
    return {dot,trace,draw};
  }
  // Samples in neighbouring cells share the same world coordinates even
  // when one of them crosses the end of a lap.
  // Keep the random sequence intact but release the main thread regularly
  // while preparing the eight landscapes. Even static views can be resized.
  let sliceStart=performance.now();
  async function breathe(){
    if(window.scheduler?.yield)await window.scheduler.yield();
    else await new Promise(resolve=>setTimeout(resolve,0));
    sliceStart=performance.now();
  }
  const due=()=>performance.now()-sliceStart>9;
  async function plane(length,build){
    const layers=[],tiles=new Map(),pool=[],step=200;
    // Moving specks are removed from the static print, not duplicated.
    // Bin by home position so a gust can carry them over a tile boundary.
    const breezes=new Map(),count=length/step;
    function add(x,r,draw){
      layers.push({x,r,draw});
      if(!draw.loose)return;
      for(const [dx,y,radius,c,amplitude] of draw.loose){
        const home=mod(x+dx,length),index=floor(home/step);
        if(!breezes.has(index))breezes.set(index,new Map());
        const group=breezes.get(index);
        if(!group.has(c))group.set(c,[]);
        group.get(c).push([home,y,radius,amplitude]);
      }
      draw.loose=null;
    }
    function drift(left,angle){
      if(!breezes.size)return;
      const pad=9;
      const lights=highlights();
      for(let j=floor((left-pad)/step);j<=floor((left+view+pad)/step);j++){
        const group=breezes.get(mod(j,count));
        if(!group)continue;
        const origin=floor(j/count)*length-left;
        for(const [ink,dots] of group){
          ctx.beginPath();ctx.fillStyle=ink;
          for(const [x,y,r,a] of dots){
            if(x+origin<-pad || x+origin>view+pad)continue;
            // The wave travels with the landscape. All oscillations complete
            // an integer number of cycles on a lap. Negative a denotes water.
            const f=angle*24-.026*x+.015*y;
            const flutter=angle*37-.068*x-.051*y;
            const dx=a>0?a*(1.48*sin(f)+.42*sin(flutter)):a*.57*sin(f);
            const dy=a>0?a*(.86*cos(f)+.43*cos(flutter)):a*(.84*sin(flutter)+.38*cos(f));
            const X=x+origin+dx,Y=y+dy;
            point(X,Y,r);
            // A travelling patch of light follows the breeze across foliage,
            // snow crystals, the white crest of the wave, and flooded terraces.
            const bright=.6*sin(f-angle*13)+.4*cos(flutter+.43*y);
            if(bright>.35){
              const strength=smooth(.35,1,bright);
              lights.catchLight(X,Y,r*strength*(a<0?1.95:1.62),sin(x*.18)>(a>0?-.28:.24));
            }
          }
          ctx.fill();
        }
      }
      lights.draw();
    }
    async function scatter(sample){
      for(let start=0;start<length;start+=step){
        const ink=cloud();
        sample(ink,start,start+step);
        add(start,step+86,ink.draw);
        if(due())await breathe();
      }
    }
    // Feather a few pixels of each distant layer into its neighbour.
    // Only the density of the original dots changes along this soft edge.
    function mask(fn,bottom){
      add(length/2,length/2,(left,right)=>{
        const lo=floor(left/2)*2-2,hi=ceil(right/2)*2+2;
        const edge=[];
        for(let x=lo;x<=hi;x+=2)edge.push(fn(x*N/length,x));
        ctx.save();ctx.fillStyle='white';
        for(const [offset,opacity] of [[-3,.18],[-.5,.38],[1.8,.65],[4,1]]){
          ctx.beginPath();
          for(let i=0;i<edge.length;i++)ctx.lineTo(lo+2*i,edge[i]+offset);
          for(let x=hi;x>=lo;x-=2)ctx.lineTo(x,typeof bottom==='number'?bottom:bottom(x));
          ctx.closePath();ctx.globalAlpha=opacity;ctx.fill();
        }
        ctx.restore();
      });
    }
    await build(add,scatter,mask,length);
    if(due())await breathe();
    function paint(idx,res){
      // A rolling buffer bounds the number of surfaces, including when
      // a tab is resized or the very first strip comes back into view.
      let tile=pool.pop();
      if(!tile){
        tile=document.createElement('canvas');
        tile.width=(step+4)*res;tile.height=H*res;
        tile.addEventListener('contextrestored',()=>{tiles.clear();render()});
      }
      // Rasterise dense, mostly static stipples into ordinary bitmaps.
      ctx=tile.getContext('2d',{willReadFrequently:true});
      ctx.resetTransform();ctx.clearRect(0,0,tile.width,tile.height);
      const start=idx*step-2,end=start+step+4;
      ctx.scale(res,res);ctx.translate(-start,0);
      for(const {x,r,draw} of layers){
        if(r===length/2){draw(start,end);continue}
        const offset=Math.round(((start+end)*.5-x)/length)*length;
        if(x+offset+r<start || x+offset-r>end)continue;
        ctx.save();ctx.translate(x+offset,0);draw();ctx.restore();
      }
      ctx=screen;tiles.set(idx,tile);return tile;
    }
    // Prepare at most one strip ahead during an idle period. Skip stale
    // requests after a pause or a jump, and keep the synchronous fallback.
    let queued=false,nextKey;
    function prepaint(deadline){
      queued=false;
      if(!paused && visible && !document.hidden && !tiles.has(nextKey)
        && deadline.timeRemaining()>7)paint(nextKey,2);
    }
    function drawPlane(u,angle=u*TAU/N){
      const res=2,left=length*u/N-view*anchor;
      const begin=floor(left/step),end=floor((left+view)/step);
      for(const [key,tile] of tiles){
        if(mod(key-begin,count)>end-begin+1){pool.push(tile);tiles.delete(key)}
      }
      for(let j=begin;j<=end;j++){
        const key=mod(j,count),tile=tiles.get(key)||paint(key,res);
        const pos=j*step-left;
        const x=Math.round(pos*px)/px,w=Math.round((pos+step)*px)/px-x;
        ctx.drawImage(tile,(2+x-pos)*res,0,w*res,H*res,x,0,w,H);
      }
      drift(left,angle);
      nextKey=mod(end+1,count);
      if(!queued && !paused && visible && !tiles.has(nextKey) && window.requestIdleCallback){
        queued=true;
        window.requestIdleCallback(prepaint);
      }
    }
    // The first frame needs several strips per plane, including the densely
    // shaded mountains. Prepare them in small batches before starting the loop.
    drawPlane.prime=async u=>{
      const left=length*u/N-view*anchor;
      for(let j=floor(left/step);j<=floor((left+view)/step);j++){
        if(due())await breathe();
        paint(mod(j,count),2);
      }
    };
    return drawPlane;
  }
  // The white face of each peak is left open. Bands of closer, darker
  // points follow the folds on the shaded face.
  function peak(add,x,y,width,base,c){
    const h=base-y;
    function top(t){
      const side=Math.sign(t);
      const slope=(Math.hypot(t,.056)-.056)/.946;
      return y+h*slope+min(abs(t)*6,1)*(3.7*sin(16*t+side)+2*sin(33*t)+1.2*sin(52*t+x));
    }
    const ink=cloud();
    const spine=t=>width*(.084*sin(t*11)-.05*sin(t*6)+.095*t+.04*t*sin(.5*x+25*t));
    for(let i=-width;i<=width;i+=rand(1.6,2.8)){
      const a=top(i/width);
      ink.dot(i,a+rand(-1.1,1.1),rand(.7,1.32),c);
      if(rand()<.52)ink.dot(i+rand(-1,1),a+rand(1.2,5),rand(.6,1.1),c+'a0');
      if(a>base-3 || rand()<(i<0?.75:.1))continue;
      const reach=(base-a)*rand(.15,i>0?1:.65);
      const lean=rand(.26,.97)*(i>0?1:-1);
      for(let j=3;j<reach;j+=rand(1.6,5.3)){
        const x1=i+lean*j+sin(.13*j)*3;
        if(a+j>top(x1/width))
          ink.dot(x1+rand(-1,1),a+j,rand(.56,1.16),i<0?c+'7c':c+'e0');
      }
    }
    for(let j=2;j<h;j+=2.5){
      const a=spine(j/h);
      if(top(a/width)<y+j)ink.dot(a+rand(-1,1),y+j,rand(.68,1.14),c);
    }
    // Broken vertical veins make the lit face read as crags.
    for(let j=5;j<h;j+=1.55){
      const f=j/h;
      for(let i=0;i<6;i++){
        const dx=spine(f)+rand(1,1+width*.31*f)*rand(.15,1);
        if(top(dx/width)<y+j && rand()>.19+f*.46)
          ink.dot(dx,y+j+rand(-1,1),rand(.57,1.09),c+'b5');
      }
    }
    // Near the summit the wind strips the spurs, leaving fingers of snow
    // in the gullies. The eastern, shaded face holds snow farther down.
    const snowDepth=max(0,85-y*.81);
    const snowy=y<80;
    function snowline(i){
      const z=i/width,phase=x*.071;
      const gully=(.5+.5*cos(z*38+phase+sin(z*12)))**2;
      const scallop=sin(z*71+phase)*1.8+sin(z*127)*1.08;
      return y+snowDepth*(.62+.17*smooth(-.07,.1,z)+.26*gully-.19*abs(z))+scallop;
    }
    const ice=cloud(),under=cloud();
    const lastSeed=seed;
    if(snowy)for(let i=-width*.58;i<=width*.58;i+=rand(.93,1.65)){
      const high=top(i/width),edge=snowline(i);
      if(high>=edge)continue;
      const shadow=i>spine((edge-y)/h);
      ice.dot(i,high+rand(-.4,.9),rand(.71,1.16),shadow?'#5699b8':'#82afca',-.035);
      for(let j=high+2;j<edge;j+=rand(2.4,5.7)){
        const r=i-spine((j-y)/h);
        if(r>0 && rand()<.44+.37*sin(r*.25-j*.062))
          ice.dot(i,j,rand(.55,1.04),r<5?'#8bbfd9':'#acdaea',-.035);
      }
      const extent=rand(3,16)*(shadow?1.23:.92);
      for(let j=0;j<extent;j+=rand(1.27,2.82)){
        const dx=i+Math.sign(i)*j*.4;
        if(edge+j<top(dx/width))continue;
        under.dot(dx+rand(-.46,.46),edge+j,rand(.62,1.08),j<3?c:c+'86');
      }
      if(rand()<.46)ice.dot(i,edge+rand(1,4),rand(.65,1.34),'#fff');
    }
    // White paper shows through the cap. A finer blue grain defines
    // the rock immediately below it, with sparse marks on the sunny side.
    const rock=cloud();
    for(let i=-width;i<=width;i+=rand(1.38,2.46)){
      const edge=snowy?max(top(i/width),snowline(i)):top(i/width);
      for(let b=edge;b<base;b+=rand(1.75,4.34)){
        const dark=i>spine((b-y)/h);
        if(rand()<(dark?.8:.18)+.115*sin(.19*i-.073*b))
          rock.dot(i+rand(-.61,.61),b,rand(.5,1.07),dark?c+'7e':c+'56');
      }
    }
    seed=lastSeed;
    add(x,width+16,()=>{
      ctx.beginPath();
      for(let i=-width;i<=width;i++)ctx.lineTo(i,top(i/width));
      ctx.lineTo(width,base+10);ctx.lineTo(-width,base+10);ctx.closePath();
      // Use white only to occlude the distant ridge.
      ctx.fillStyle='white';ctx.fill();ctx.clip();
      rock.draw();ink.draw();
      if(snowy){
        under.draw();
        ctx.beginPath();
        ctx.moveTo(-width,y-2);
        for(let i=-width;i<=width;i++)ctx.lineTo(i,snowline(i));
        ctx.lineTo(width,y-2);ctx.closePath();ctx.clip();
        ctx.fillStyle='white';ctx.fill();
      }
    });
    if(snowy)add(x,width+16,ice.draw);
  }
  // Two separate ridgelines move behind the cultivated hills.
  function ridge(u,front){
    const [m,c,d,a,t,p,f,r]=weights(u);
    const q=(u-2)*TAU*14/N+front*2.74;
    const dune=front?132+23*sin(q)+6*sin(2*q+.6):103+20*cos(q+.64)+5*sin(q*2);
    const hill=sin(period(u,13)+front*2)*10+6*sin(period(u,21)-front);
    return m*(135+front*15+hill)+c*(front?166:143)+d*dune+
      a*(130+front*25+hill*.88)+t*(92+front*28+hill*1.54)+
      p*(82+front*27+hill*1.65)+f*(114+front*19+hill*1.23)+r*(99+front*30+hill*1.15);
  }
  const horizon=125,beacon=698;
  function headland(add){
    const {dot,trace,draw}=cloud();
    const blue='#345968',red='#bd4931';
    // The island and the foot of the tower share a small, level rock shelf.
    const sill=106;
    for(let x=-83;x<=76;x+=1.14){
      const cliff=abs(x),rough=smooth(9,26,cliff);
      const top=sill-1.4+rough*(.28*(cliff-8)+1.98*sin(.17*x)+1.04*sin(.32*x));
      if(top>horizon+1.5)continue;
      for(let y=top;y<=horizon+2;y+=rand(.96,2.02)){
        const dark=x>4 || sin(.23*x-.15*y)>.61;
        const ink=y-top<3.6?(dark?'#547469':'#779477'):dark?'#405e69':'#78949a';
        dot(x+rand(-.45,.45),y,rand(.68,1.15),ink);
      }
    }
    for(let i=0;i<37;i+=1.34){
      const w=4.4+i*.092;
      for(let j=-w;j<w;j+=1.53){
        const c=(i>8 && i<16) || (i>25&&i<32) ? red:j>1?'#95a9b2':'#fffefa';
        dot(j,72+i,rand(.76,1.05),c);
      }
      dot(w,72+i,.9,blue);dot(-w,72+i,.78,blue);
    }
    for(let x=-5;x<=5;x+=1.6){
      trace(x,66,x,71,abs(x)>3?blue:'#ecaf4d',.95,1.55,.13);
      trace(x,65,x,60+abs(x)*.83,red,1.02,1.32,.12);
    }
    trace(-7,72,8,72,blue,1.18,1.5,.17);
    trace(-2,sill+1,-2,101,blue,1.17,1.66);
    trace(0,61,0,57,blue,.78,1.7);
    for(let x=-12;x<13;x+=1.04){
      const base=sill+.75+rand(-.43,.43);
      for(let y=base;y<base+rand(3,5);y+=1.22)
        dot(x+rand(-.45,.45),y,rand(.74,1.13),x>1?'#324e5c':'#5d7676');
    }
    // Small broken reflections tie the rocks to the level water.
    for(let i=0;i<156;i++){
      const x=rand(-71,72),d=rand(0,1);
      dot(x,horizon+2+d*d*9,rand(.57,1.06)*(1-.47*d),abs(x)<13?'#57757d':'#679ba7');
    }
    add(beacon,90,draw);
  }
  function outcrops(add){
    const {dot,draw}=cloud();
    for(const [offset,width,h] of [[-88,55,42],[-26,50,62],[11,28,54],[53,42,34],[195,61,39]]){
      for(let x=-width;x<width;x+=1.43){
        const t=x/width;
        const height=h/(1+Math.pow((t+.11)*1.96,6))+.11*h*(1-t*t);
        const y=133-height+1.17*sin(x*.38)+rand(-1,1);
        for(let j=y;j<135;j+=rand(1.35,3.26)){
          const shade=t+.23*sin(.3*x+.039*j)+.13*sin(j*.7);
          if(shade<-.12 && rand()<.58 && j-y>2)continue;
          dot(offset+x+rand(-.57,.57),j,rand(.71,1.13),shade>.08?'#c67551':'#efac60');
        }
      }
    }
    add(1340,266,draw);
  }
  // Broken banks of cloud move with the distant landscape. The upper
  // edges are airy and the undersides pick up the local horizon colour.
  function skyBanks(add,L){
    for(let x=0;x<L;x+=rand(99,214)){
      const w=weights(x*N/L),y=rand(21,74),width=rand(63,137);
      const cloudlet=cloud(),flat=w[2]+w[3]*.42;
      const pale=palette(w,[0x91b8ce,0x83bdd2,0xe7ad68,0xdfb467,0xa7cac5,0x90b8b4,0xd1af79,0x8ebbbf]);
      const cool=palette(w,[0x5487a2,0x589ab8,0xc47a42,0xc68443,0x658f95,0x619698,0xaf834c,0x629394]);
      const tilt=rand(-.068,.068);
      for(let j=0;j<6;j++){
        const mx=rand(-.66,.68)*width, my=rand(-5,4), r=rand(.16,.41)*width;
        const height=rand(6,19)*(1-flat*.63);
        for(let i=0;i<r*3.6;i++){
          const u=rand(-1,1),z=mx+u*r;
          const f=Math.sqrt(1-u*u),t=rand();
          const py=my-height*f*t*t+y+tilt*z+sin(z*.042)*2.2;
          const a=rand(.55,1.16)*(1-.46*abs(u));
          cloudlet.dot(z,py,a,t<.29&&rand()<.68?cool:pale);
        }
      }
      add(x,width*1.17,()=>{
        ctx.globalAlpha=.58;cloudlet.draw();
      });
    }
  }
  // A distant ridge is visible through the open plains. Leave the sea
  // horizon and the snowfield unbroken.
  async function farRange(scatter,L){
    await scatter(({dot},start,end)=>{
      for(let x=start;x<end;x+=rand(.94,1.96)){
        const u=x*N/L,w=weights(u),amount=w[3]+w[6]+.66*w[5]+.51*w[2];
        if(amount<.08)continue;
        const h=ridge(u,0)-amount*(31+10*sin(period(u,24))+6*cos(period(u,53)));
        const c=palette(w,[0x91b5ba,0xaad0d6,0xe8a35f,0xc79e59,0x87b297,0x7baaa9,0x96ac80,0x90b8b2],.64);
        for(let i=0;i<18;i+=rand(1.88,4.1)){
          if(rand()<i*.039)continue;
          dot(x-start+i*.74,h+i+rand(-.8,.8),rand(.52,1.15)*amount,c);
        }
      }
    });
  }
  const mountains=await plane(6000,async (add,scatter,mask,L)=>{
    const before=seed;
    skyBanks(add,L);
    await farRange(scatter,L);
    seed=before;
    outcrops(add);seed=before;
    for(let j=0;j<2;j++){
      mask(u=>ridge(u,j)+1,200);
      await scatter(({dot},start,end)=>{
        for(let x=start;x<end;x+=rand(1.3,2.67)){
          const u=x*N/L,w=weights(u),[m,c,d]=w;
          if(rand()<c*.98+m*.27)continue;
          const y=ridge(u,j);
          const grade=(ridge(u+.004,j)-ridge(u-.004,j))/.008/(L/N);
          const shadow=smooth(-.13,.27,grade);
          const ink=palette(w,j?grass:farHill);
          const light=palette(w,[0xb7cbd3,0xcee4ed,0xeeb570,0xe2ba6c,0x9bc2ae,0x99c1bb,0xcdc583,0xb0ccc5]);
          dot(x-start,y+rand(-.64,.64),rand(.65,1.16),ink);
          const depth=rand(4,10)+shadow*rand(22,48+14*d);
          for(let i=1;i<depth;i+=rand(1.7,5.5)){
            const dx=i*(.3+shadow*.9),v=u+dx*N/L;
            const py=ridge(v,j)+i*(.76+.14*sin(x*.05))+rand(-1,1);
            if(py>194)break;
            dot(x-start+dx,py,rand(.56,1.16),rand()<shadow*.68?ink:light);
          }
          if(d>.18){
            // Leeward ripples curl down the steep side of the dunes.
            for(let k=1;k<=6;k++){
              if(rand()>.75*d*shadow)continue;
              const dy=(k*k*.78+1.5)*(.74+sin(x*.027)*.28);
              dot(x-start,y+dy+rand(-.55,.55),rand(.69,1.02),j?'#aa512f':'#d58249',k===1?1.4:0);
            }
          }
        }
      });
    }
    peak(add,-174,68,176,172,'#7395a5');
    if(due())await breathe();
    peak(add,294,75,147,175,'#82a0b2');
    if(due())await breathe();
    peak(add,32,37,176,176,'#365c74');
    if(due())await breathe();
    peak(add,169,66,150,178,'#577c92');
    if(due())await breathe();
    peak(add,-71,94,140,183,'#688ca0');
    if(due())await breathe();
  });
  // A level horizon, two projecting headlands, and a single waterline.
  // Both the rolling surf and its wet edge use these world coordinates.
  const seaScale=900,shoreStart=302,shoreEnd=1534;
  function waterline(x){
    const u=x/seaScale;
    return 172+5.4*sin(13*u+.2)+2.4*sin(26*u-1.45)+.9*sin(61*u);
  }
  function inlet(x){
    const side=x<900?1:-1;
    const reach=side===1?x-shoreStart:shoreEnd-x;
    const lip=waterline(x);
    const slope=1-smooth(0,218,reach);
    const spur=sin(reach*.046+side)*3+sin(reach*.116)*.87;
    return mix(horizon,lip,slope)+spur*sin(PI*slope);
  }
  // Sweep ribbons of dots up the face of a breaker. The thin light
  // gaps between them curve with the roll, ending in fingers of spray.
  function breaker(add,x,y,scale){
    const deep='#194b70',blue='#29739f',aqua='#4baeb6',pale='#91d2d8';
    const foam=cloud(),face=cloud(),rim=cloud();
    const pointAt=(curve,t)=>{
      const s=1-t,a=s*s*s,b=3*t*s*s,c=3*t*t*s,d=t*t*t;
      return [a*curve[0]+b*curve[2]+c*curve[4]+d*curve[6],
              a*curve[1]+b*curve[3]+c*curve[5]+d*curve[7]];
    };
    function trail(ink,curve,col,size,n,jitter=.42,drift=0){
      for(let j=0;j<=n;j++){
        const [a,b]=pointAt(curve,j/n);
        const radius=rand(.74,1.16)*size;
        ink.dot(a*scale+rand(-jitter,jitter),y+b*scale+rand(-jitter,jitter),radius,col,drift);
      }
    }
    // The back rises gently. The inner face folds over a pocket of sky.
    const outer=[-141,1,-39,-7,-87,-104,23,-64];
    const inner=[80,1,-9,4,-35,-69,38,-47];

    const lip=[23,-64,39,-60,46,-53,47,-39];
    const shape=new Path2D();
    shape.moveTo(outer[0],outer[1]);shape.bezierCurveTo(...outer.slice(2));
    shape.bezierCurveTo(...lip.slice(2));shape.lineTo(38,-47);
    shape.bezierCurveTo(-35,-69,-9,4,80,1);shape.closePath();
    const bands=[0,.036,.074,.107,.153,.184,.24,.28,.32,.39,.44,.48,.52,.59,.65,.73,.79,.83,.87,.91,.96,1,.37,.56,.69,.26,.47,.87,.12,.76,.93];
    for(let j=0;j<bands.length;j++){
      const f=bands[j];
      const arc=outer.map((v,k)=>mix(v,inner[k],f));
      const ink=f<.22?aqua:f<.51?blue:deep;
      const n=ceil(106*scale);
      for(let k=0;k<=n;k++){
        const t=k/n,[a,b]=pointAt(arc,t);
        const bright=sin(21*f+t*2)> .59 || j===11;
        const fade=smooth(-1,14,-b);
        if(rand()<.12+.34*(1-fade))continue;
        if(bright && k%3===0)curlLight.push({x:x+a*scale,y:y+b*scale,t,f});
        face.dot(a*scale+rand(-.66,.66),y+b*scale+rand(-.64,.64),
          rand(.73,1.26)*(.68+.32*fade),bright?pale:ink);
        if(rand()<.53 && !bright)
          face.dot(a*scale+rand(-1.5,1.5),y+b*scale+rand(-1,1),rand(.59,1.09),ink);
      }
    }
    trail(rim,outer,blue,.9,ceil(117*scale));
    trail(rim,inner,deep,1.04,ceil(90*scale));
    trail(foam,lip,blue,1.1,ceil(26*scale));
    for(let j=0;j<12;j++){
      const f=.53+.46*j/11;
      const [a,b]=pointAt(outer,f),reach=rand(9,18),drop=j<5?rand(-7,3):rand(1,12);
      const arc=[a,b+3,a+rand(0,9),b-rand(6,15),a+reach+rand(2,10),b-rand(4,13),a+reach,b+drop];
      trail(foam,arc,'#ffffff',2.25,ceil(17*scale));
      trail(foam,arc.map((v,i)=>v+(i%2===1?-1.35:0)),j%2?aqua:blue,.84,ceil(16*scale),.38);
      for(let k=0;k<4;k++){
        const dx=a+reach+rand(-5,13),dy=b+drop+rand(-12,7);
        foam.dot(dx*scale,y+dy*scale,rand(.53,1.15),k%3?pale:blue,-1.07);
      }
    }
    for(let i=0;i<6;i++){
      const a=10+7*i,b=-59+i*i*.46;
      const arc=[a,b,a+7,b-7,a+16,b+4,a+rand(8,15),b+rand(8,20)];
      trail(foam,arc,'#ffffff',2.4,ceil(18*scale));
      trail(foam,arc,blue,.87,ceil(15*scale),.4);
      foam.dot((arc[6]+rand(-2,3))*scale,y+(arc[7]+rand(3,6))*scale,rand(.67,1.18),blue,-.95);
    }
    for(let j=0;j<43;j++){
      const t=rand(),a=22+t*51+rand(-8,8),b=-77+27*t*t+rand(-9,11);
      foam.dot(a*scale,y+b*scale,rand(.55,1.26),j%3?pale:blue,-rand(.52,1.61));
    }
    // Let the foot run out in tapering streaks instead of meeting
    // the sea along the straight bottom of the occlusion mask.
    for(let i=0;i<9;i++){
      const a=-105+20*i;
      const end=a+rand(38,74);
      trail(rim,[a-19,rand(-7,-2),a+2,2,end-17,rand(-2,9),end,rand(1,6)],
        i%3?pale:aqua,.91,ceil(39*scale),.76);
    }
    for(let i=0;i<260;i++){
      const a=rand(-114,88),b=1+1.6*sin(a*.073)+rand(-3.2,3.2);
      foam.dot(a*scale,y+b*scale,rand(.67,1.23),i%4?'#ffffff':pale,i%6?0:-.59);
    }
    const radius=145*scale+8;
    add(x,radius,()=>{
      ctx.save();ctx.translate(0,y);ctx.scale(scale,scale);
      ctx.fillStyle='white';ctx.fill(shape);ctx.restore();
      face.draw();rim.draw();
    });
    add(x,radius,foam.draw);
  }
  // Spent waves appear as low, broken fans, well below the main curl.
  function swell(add,x,width,height){
    const {dot,draw}=cloud();
    for(let i=-width;i<width;i+=1.49){
      const f=i/width,t=f<0?1+f:1-f;
      const y=waterline(x+i)-13;
      const rise=height*smooth(0,1,t)**(f<0?1.35:2.8);
      const tip=y-rise+sin(.14*i)+.68*sin(.31*i);
      for(let j=0;j<rise;j+=rand(1.4,3)){
        if(rand()<.18)continue;
        dot(i+rand(-.5,.5),tip+j,rand(.66,1.01),j<rise*.55?'#346c91':'#74b1c0');
      }
      if(rand()<t){
        dot(i,tip,rand(.78,1.26),'#ffffff',-.78);
        dot(i,tip-rand(1.6,4.4),rand(.66,.99),'#66aec5',-.87);
      }
    }
    add(x,width+4,draw);
  }
  const facets=[],curlLight=[];
  const sea=await plane(7200,async (add,scatter,mask,L)=>{
    // Hide only the area between the land and the shore. The horizon
    // stays horizontal even as the land juts into the water at each end.
    mask((u,x)=>mix(205,inlet(x),smooth(0,55,min(x-shoreStart+22,shoreEnd+22-x))),205);
    await scatter(({dot},start,end)=>{
      for(let x=max(shoreStart,start);x<min(end,shoreEnd);x+=rand(1.05,2.23)){
        const a=x-start,top=inlet(x),lip=waterline(x),span=lip-top;
        if(span<.3)continue;
        const fade=smooth(0,11,span);
        if(top<horizon+.3)dot(a,horizon+rand(-.38,.38),rand(.61,.98),'#78a5b6');
        // Sunlit fragments are spaced more widely at the near shore.
        for(let j=0;j<17;j++){
          const f=j/17;
          const depth=.044+.956*(.48*f+.52*f*f);
          const swell=sin(x*.032+j*4.4)+.5*sin(x*.074+j*1.6);
          const y=mix(horizon,lip,depth)+swell*(.3+1.1*depth);
          if(y<top+.42 || y>lip-1.8)continue;
          const light=.42*sin(.038*x+j*1.47)+.31*cos(x*.081-j*4.16);
          if(rand()+light<.27)continue;
          const tint=depth<.3?'#3787a7':depth<.72?'#1ea5af':'#6bbeb5';
          const pale=depth<.3?'#8cc8d8':depth<.72?'#78d2d4':'#a9d7c7';
          const opacity=fade*smooth(0,3,y-top);
          // Anchor reflections to existing wave faces, clear of the breaker.
          if((x<753 || x>878 || y>162) && floor(x*7+j)%5===0)
            facets.push({x,y,j,depth,opacity,warmth:.47+.42*sin(3.7*x+j)});
          dot(a,y+rand(-.46,.46),rand(.6,1.14)*opacity,rand()<.52?tint:pale);
          if(rand()<.44)
            dot(a+1,y+rand(.74,2.06),rand(.59,1.04)*opacity,pale,j%3===1?-.78:0);
        }
        // Broken parallel foam lines bend inland with the beach.
        const offset=sin(x*.056)+.64*cos(x*.11);
        for(let k=0;k<3;k++){
          const h=lip-2.75-k*4+offset*(.8+k*.38)+1.7*sin(x*.057+k*4);
          if(h<top || sin(x*.052+k*2.7)<rand(-.62,.87))continue;
          dot(a,h,rand(.68,1.17)*fade,k?'#50aaa9':'#82bdb4',k===0?-.78:0);
          dot(a,h+1.4,rand(.82,1.42)*fade,'#fff',-.54);
        }
        if(top>horizon+.2){
          const land=x<900?'#78958b':'#cc9c64';
          const h=smooth(.5,16,top-horizon);
          for(let j=0;j<5;j++)
            dot(a+rand(-.6,.6),top-rand(0,6)*h,rand(.66,1.13)*h,rand()<.47?land:'#93a9a3');
          if(rand()<.8)dot(a,top+rand(1,2.8),rand(.67,1.12)*fade,'#9ccac5');
        }
      }
    });
    // Damp sand carries the last colour of the sea a little way inland.
    await scatter(({dot},start,end)=>{
      for(let x=max(start,shoreStart-10);x<min(end,shoreEnd+10);x+=rand(1.25,2.28)){
        const a=x-start,s=waterline(x),f=smooth(0,86,min(x-shoreStart+10,shoreEnd+10-x));
        for(let h=0;h<31;h+=rand(1.67,4.74)){
          const mixZone=sin(x*.05+h*.37)+.63*sin(x*.016);
          const wet=h<5+mixZone*1.74;
          const ink=wet?(rand()<.35?'#91b3a4':'#bfa47d'):(rand()<.42?'#d3a16c':'#edc58c');
          if(wet || rand()<.34+.19*mixZone)
            dot(a+.54*rand(-1,1),s+h+rand(-.7,.8),rand(.61,1.11)*f,ink);
        }
        if(rand()<.68)dot(a,s-.6+sin(.094*x),rand(.76,1.22)*f,'#f4fffc',-.5);
      }
    });
    // A pair of shelves continues the wooded point and the first dune
    // into the shallows at opposite ends of the beach.
    await scatter(({dot},start,end)=>{
      for(let x=max(shoreStart-80,start);x<min(shoreEnd+110,end);x+=rand(.95,1.98)){
        const reach=x<900?x-shoreStart:shoreEnd-x;
        if(reach>212)continue;
        const edge=inlet(x),fade=smooth(-110,15,reach)*(1-smooth(85,212,reach));
        const height=18+7*sin(.044*x)+4*cos(.083*x)+9*(1-smooth(12,60,reach));
        for(let j=0;j<height;j+=rand(1.47,2.78)){
          if(rand()<j/height*.82)continue;
          dot(x-start,edge-j,rand(.61,1.16)*fade,x<900?'#7b9990':j<4?'#a79271':'#d3a36b');
        }
      }
    });
    headland(add);
    if(due())await breathe();
    breaker(add,853,159,1.07);
    if(due())await breathe();
    swell(add,603,54,10);
    swell(add,1159,101,21);
  });
  // Keep other scenes' existing seed independent of edits to the coast.
  seed=3267174080;
  function beach(u){
    return smooth(.33,.65,u)*(1-smooth(1.42,1.73,u));
  }
  function foothill(u){
    const [m,c,d,a,t,p,f,r]=weights(u);
    return 161+29*c-12*r-12*t-25*p-24*f+sin(period(u,14)+.7)*(7+4*d)+
      3*cos(period(u,25))+sin(period(u,8))*(m*7+3*a);
  }
  function bank(u){
    const [,c,d,a,t,p,f,r]=weights(u);
    return 184+3*c-12*d-6*r-3*a-8*t+4*p+2*f+sin(period(u,18)+.68)*5+2*sin(period(u,27));
  }
  function fir(add,x,y,h,shade,light,distant=false){
    const {trace,dot,draw}=cloud(),dx=rand(-.06,.06)*h;
    const size=distant?.85:1.19;
    if(!distant)shadow(add,x,y,h*.53,'#365c5b');
    trace(0,y,dx,y-h,shade,size,2.15,.44);
    for(let j=4;j<h*.85;j+=rand(2.1,4.05)){
      const f=j/h,t=dx*(1-f),a=y-h+j;
      for(const side of [-1,1]){
        const branch=(.095+f)*.24*h*rand(.63,1.12);
        const z=a+branch*rand(.2,.57);
        trace(t,a,t+side*branch,z,side<0?light:shade,size,2.25,.74,1);
        for(let q=0;q<branch;q+=rand(1.6,3.8))
          dot(t+side*q,mix(a,z,q/branch)+rand(-1.7,3.5),rand(.51,1.28)*size,rand()<(side<0?.82:.16)?light:shade,!distant && q>branch*.72?1.35-.45*f:0);
      }
    }
    add(x,h*.36+4,draw);
  }
  function tree(add,x,y,h,acacia,far=false,tropical=false){
    const {trace,dot,draw}=cloud();
    const colors=acacia?(far?['#c4ad68','#c1b06c','#d1b977']:['#65572a','#a4842b','#e1b544']):
      tropical?(far?['#448c82','#73ac97','#bed0a1']:['#082f36','#1e6c48','#90bd48']):
      (rand()<.5?['#082c38','#246053','#87ad85']:['#0b3440','#24645e','#8bb6ab']);
    if(!far)shadow(add,x,y,h*.66,acacia?'#9d7130':'#235d4d');
    const bark=acacia?(far?'#b09661':'#815638'):'#315a4c';
    const spread=h*(acacia?.72:tropical?.41:.32),lean=h*rand(-.12,.12);
    const joint=y-h*(tropical?.5:rand(.27,.38)),size=far?.86:1.28;
    // A trunk is a tapering cluster of specks, with the branches arcing
    // away to the edge of the crown instead of meeting in a hard fork.
    const count=ceil((y-joint)/1.86);
    for(let i=0;i<=count;i++){
      const f=i/count;
      const dx=lean*f+sin(f*PI)*h*.017;
      dot(dx,mix(y,joint,f),size*rand(.85,1.21),bark);
      if(h>49)dot(dx+rand(1,2.15),mix(y,joint,f)+rand(-1.1,.8),size*rand(.65,1.12),bark);
    }
    for(let i=-3;i<=3;i++){
      const f=i/3,ax=lean+f*spread*rand(.81,1.07);
      const ay=y-h*(acacia?.93-.125*f*f:tropical?.89-.17*f*f:.85-.29*f*f)+rand(-2,2);
      const elbow=mix(lean,ax,.48),by=mix(joint,ay,rand(.37,.54));
      trace(lean,joint+rand(-1,3),elbow,by,bark,size*.94,2.13,.52,-h*.025);
      trace(elbow,by,ax,ay,bark,size*.77,2.33,.64,h*.034);
      const w=h*(acacia?.295:.22)*rand(.84,1.2),b=h*(acacia?.11:tropical?.146:.19)*rand(.8,1.19);
      if(tropical && !far && rand()<.63){
        const len=rand(.14,.43)*h;
        // Every liana starts at a branch tip in the canopy.
        for(let l=1;l<len;l+=2.42){
          const vine=ax+1.68*sin(l*.18)+rand(-.4,.4);
          dot(vine,ay+l,rand(.65,1.18),l%11<4?'#78a449':'#255d49');
          if(l%8<4)dot(vine+1.85*cos(l*.38),ay+l+1.5,1.22,i%2?'#abca53':'#72af46');
        }
      }
      const n=ceil(w*b*(far?.46:.54)+5);
      for(let k=0;k<n;k++){
        const r=Math.sqrt(rand()),t=rand(0,TAU),v=r*sin(t),u=r*cos(t);
        const z=v+.13*sin(u*5+i);
        const s=rand()-.51*z-.36*u-.14*f+.1*sin(9*u);
        const brightLeaf=!acacia && !far && s>1.33;
        const ink=brightLeaf?(tropical?(s>1.58?'#fff5be':'#eecc57'):(s>1.6?'#fff5d9':'#c5e4ef')):
          colors[s<.42?0:s<.94?1:2];
        dot(ax+u*w,ay+z*b,rand(.6,acacia?1.24:1.05)*size,ink,!far && r>.84 && k%4===0?1.55:0);
      }
    }
    add(x,h*1.4+6,draw);
  }
  // Broken pools of shade extend away from the high lights on the left.
  function shadow(add,x,y,width,ink){
    const {dot,draw}=cloud();
    for(let i=0;i<width*2.1;i++){
      const t=rand(),z=rand(-1,1);
      dot((t*t-.12)*width,y-2+z*(4-2*t),rand(.58,1.48)*(1-.51*t),ink+(t>.66?'43':'83'));
    }
    // Root flare is denser at the foot of a tree and dissolves into grass.
    const before=seed;
    for(let i=0;i<min(19,width*.52);i++){
      const f=rand(-1,1);
      dot(f*min(9,width*.21),y-4*(1-abs(f))+rand(-1.4,1.9),rand(.64,1.15),ink+'85');
    }
    seed=before;
    add(x,width+5,draw);
  }
  function palm(add,x,y,h,far=false){
    const {dot,trace,draw}=cloud(),bend=rand(-.22,.24)*h;
    const top=y-h,scale=far?.75:1;
    if(!far)shadow(add,x,y,h*.51,'#324c3e');
    for(let j=0;j<h;j+=1.62){
      const t=j/h,dx=bend*(1-(1-t)**2)+sin(t*PI)*6;
      dot(dx,y-j,scale*rand(1.25,1.94),far?'#669776':'#503e2d');
      dot(dx-1.8,y-j,scale*rand(.81,1.52),far?'#94b88a':'#96783b');
    }
    // Each leaf has a curved rachis and pairs of drooping leaflets.
    for(let j=-5;j<=5;j++){
      const side=j>0?1:-1,k=abs(j)/5;
      const reach=side*(.10+.35*sin(k*2.17))*h*rand(.8,1.15);
      const dy=(k*.52-.22)*h*rand(.68,1.1);
      const arch=h*rand(.068,.17);
      const color=far?'#5a907b':k>.65?'#073932':j<0?'#6da136':'#155539';
      const n=ceil(Math.hypot(reach,dy)*.62);
      for(let i=0;i<n;i++){
        const t=i/n;
        const a=bend+reach*t,b=top+dy*t-arch*4*t*(1-t);
        const len=h*(.029+.078*sin(t*PI))*rand(.72,1.27);
        dot(a,b,rand(.74,1.12)*scale,color);
        trace(a,b,a+side*len*.55,b+len,color,rand(.57,1.04)*scale,2.55,.75,-1.3);
        if(!far && j<=1)dot(a,b-1,rand(.6,1.15),'#a1bc46',1.52*t);
      }
    }
    add(x,h+10,draw);
  }
  // Two shoreline silhouettes. Long, bowed pinnate leaves on coconut trees,
  // compact fans on the other palms. The leaning trunks carry rings of light.
  function shorePalm(add,x,y,h,lean,coconut){
    const ink=cloud(),{dot,trace}=ink;
    const crown=y-h, s=h/110;
    for(let j=0;j<175;j++){
      const f=rand(),dx=f*h*.58;
      dot(dx+rand(-7,7),y+rand(-2.6,2.6)*(1+f),rand(.51,1.24),
        f<.34?'#83532aa1':'#976e436a');
    }
    const stem=t=>lean*t*(1.42-.42*t)-sin(t*PI)*h*.064;
    for(let j=0;j<=h;j+=1.24){
      const t=j/h,dx=stem(t),r=(coconut?2.9:3.9)*(1.08-.53*t)*(.69+.31*s);
      for(let k=-r;k<r;k+=1.17){
        const shadow=k>.2*r;
        dot(dx+k+rand(-.25,.25),y-j+rand(-.56,.56),rand(.7,1.22),
          j%5<1.28?'#583c2c':shadow?'#6c462d':k<-.36*r?'#d89946':'#936233');
      }
    }
    for(let j=-6;j<=6;j++){
      const side=j>0?1:-1, k=abs(j)/6;
      const reach=side*(coconut?.54:.36)*h*sin(.13+2.19*k)*rand(.73,1.13);
      const sag=(coconut?(.54*k-.23):(.38*k-.31))*h+sin(j*23+x)*h*.043;
      const arch=h*rand(.077,.155)*(coconut?1:.38);
      const color=k>.76?'#114a43':j<0?'#528b3b':'#176b48';
      const n=ceil((abs(reach)+abs(sag)+arch)/2.24);
      for(let i=0;i<=n;i++){
        const t=i/n,dx=lean+reach*t,dy=crown+sag*t-4*arch*t*(1-t);
        const len=(.018+.096*sin(PI*t))*h*rand(.7,1.21);
        if(!coconut && t>.37){
          for(let a=-2;a<=2;a++){
            const b=a*len*t*.53;
            dot(dx+b,dy-side*b*1.18,rand(.66,1.03),a===-2?'#92a944':color);
          }
        }else if(coconut){
          trace(dx,dy,dx+side*len*(.46+.36*t),dy+len,color,rand(.69,1),1.93,.32,-1.6);
        }
        dot(dx,dy,rand(.81,1.19),color);
        if(i%3===0)dot(dx,dy-1.1,rand(.62,1.15),j<0?'#e0c954':'#a6c54e',t>.65?.95:0);
      }
    }
    if(coconut){
      for(const [a,b] of [[-4,4],[3,4],[0,8],[7,8]]){
        const r=3.28*s;
        for(let j=0;j<34;j++){
          const theta=rand(0,TAU),dist=Math.sqrt(rand())*r;
          const dx=cos(theta)*dist,dy=sin(theta)*dist;
          dot(lean+a*s+dx,crown+b*s+dy,rand(.63,1.04),
            dx+dy<-.88*r?'#ffd465':dx+dy<0?'#b87329':'#713c1b');
        }
      }
    }
    add(x,h+abs(lean)+8,ink.draw);
  }
  function fronds(add,x,y,h,tropical){
    const {dot,draw}=cloud();
    for(let i=-3;i<=3;i++){
      const f=i/3,len=h*rand(.61,1.2);
      const c=tropical?['#06382f','#247033','#9abd34']:['#103736','#2d735c','#92ab50'];
      const color=c[(i+3)%3];
      for(let j=0;j<len;j+=1.55){
        const t=j/len,b=sin(t*PI);
        const a=f*len*t,py=y-len*(t*(1-.58*abs(f))+.37*abs(f)*b);
        dot(a,py,rand(.8,1.23),color);
        for(const side of [-1,1]){
          const size=b*len*(tropical?.122:.164)*rand(.72,1.1);
          dot(a+side*size,py+side*f*size-1,rand(.71,1.2),color,t>.74 && side===1?1.17:0);
          if(tropical)dot(a+side*size*.53,py+side*f*size*.52,1.03,color);
        }
      }
    }
    if(tropical && rand()<.42){
      for(let i=0;i<8;i++)dot(rand(-2,2),y-h*.68-i*1.46,rand(1,1.73),i%2?'#e66631':'#edb137');
    }
    add(x,h*1.5+4,draw);
  }
  // Grouped grasses take on the colour of the ground, then break into
  // narrow highlights on the blades nearest the sun.
  function grassClump(ink,x,y,h,c,light){
    for(let j=-2;j<=2;j++){
      const r=h*rand(.61,1.14);
      ink.trace(x+rand(-1,1),y,x+r*j*.37+1,y-r*(1-.24*abs(j)),j<0?light:c,.92,2.12,.36,-1.25);
      if(j===0)ink.dot(x+1,y-r,1.27,light,min(1.76,r*.15));
    }
  }
  // Following a contour downhill widens the reflecting water between
  // banks. Each contour shifts sideways as the slope opens into a valley.
  function crest(u){
    const w=weights(u),x=(u-5)*1150;
    const hills=111+24*cos(x*.012-.72)+7*sin(x*.025)+6*cos(x*.033);
    const farm=131+10*cos(x*.014)+7*sin(x*.024);
    return foothill(u)*(1-w[5]-w[6])+w[5]*hills+w[6]*farm;
  }
  function terrace(dot,x,z,y){
    const s=x-5750;
    const levels=[0,.076,.18,.302,.446,.626,.824,1.14];
    function contour(f){
      return y+(193-y)*f+(sin(s*.017+f*5)+.56*sin(s*.029-4*f))*sin(f*PI)*7;
    }
    for(let j=0;j<levels.length-1;j++){
      const a=contour(levels[j]),b=contour(levels[j+1]),gap=b-a;
      const sun=sin(s*.013+j*.42)>.12;
      const moss=sun?'#689132':'#1b614e',lit=sun?'#c6c95d':'#95bd60';
      const wall=min(gap*.43,4.6+.95*sin(.02*s+j));
      dot(z,a+rand(-.4,.4),rand(.76,1.1),lit);
      for(let k=1;k<wall;k+=rand(1,1.88))
        dot(z+rand(-.66,.66),a+k,rand(.68,1.14),rand()<.77?moss:lit);
      const p=sin(s*.034+j*1.8)+.3*sin(.075*s-1.9*j);
      if(p>.18)dot(z,a+wall+.74,rand(.69,1.06),'#ffffff');
      for(let k=wall+2;k<gap;k+=rand(2.1,4.35)){
        const sparkle=sin((a+k)*1.7+sin(.047*s)+2*j)+.38*p;
        if(sparkle>-.43 && rand()<.72)
          dot(z+rand(-1,1),a+k,rand(.62,1.06),sparkle>.75?'#67aeb1':'#a3cfc1',sparkle>1.18?-.82:0);
      }
      if(sin(s*.028+j*3.1)>.56 && gap>9)
        dot(z,b-rand(1.6,3.5),rand(.64,1.05),'#639350');
    }
  }
  function crops(dot,x,z,y){
    // Narrow rows recede towards the crest, in patches with alternating
    // directions. Density falls off in the stubble between the fields.
    const s=x-6900;
    for(let a=y+1;a<195;a+=rand(1.23,2.65)){
      const v=(a-y)/(195-y);
      const k=(s+v*72+20*sin(v*3+s*.01))/(110+v*41);
      const patch=mod(floor(k),5);
      const crop=patch===1 || patch===4;
      const stubble=patch===3;
      const q=(s-60*floor(k)+v*(crop?70:-66))/(5+8*v);
      const row=cos(q*TAU+sin(v*4+patch))>.17;
      const color=crop?(row?'#78913d':'#b0bc5a'):(row?'#bd7d23':'#e7b73f');
      if(rand()<(stubble?.31:row?.96:.51)){
        dot(z+rand(-.73,.73),a,rand(.54,1.15),stubble?'#d5a45c':color);
        if(row && !crop && !stubble && rand()<v*.42)
          dot(z+.4,a-1.6,1.01,'#f5d267',v*1.14);
      }
      if(mod(k,1)<.028)dot(z,a,1.08,'#fffbee');
    }
  }
  function house(add,x,y,s,roof,side){
    const {dot,trace,draw}=cloud();
    const dark='#493e39',clay='#9a4734';
    // The white face of the gable is set in front of the shaded wall.
    const wall=new Path2D('M-28 0V-22L-15 -38L-1 -23H29V0Z');
    const tiles=new Path2D('M-15 -38H16L32 -21H-1Z');
    for(let j=0;j<31;j+=1.47){
      for(let k=1;k<22;k+=rand(1.32,2.32))
        dot(j-1,-k+rand(-.5,.5),rand(.66,1.12),k>16?'#977059':'#c5956d');
      for(let k=0;k<17;k+=1.59)
        dot(j-15+k*.91,-38+k+rand(-.44,.44),rand(.85,1.24),k>13?clay:roof);
    }
    trace(-30,-21,-15,-39,clay,1.49,1.68);
    trace(-15,-39,1,-21,clay,1.23,1.65);
    trace(-28,-20,-28,0,'#ac8665',.93,1.87);
    trace(-1,-20,30,-20,dark,1.1,1.72);
    trace(-28,-1,29,-1,'#97755c',1.14,1.7);
    for(let j=0;j<5;j+=1.55)trace(8+j,-36,8+j,-45,'#88594a',1.06,1.48);
    for(const [a,b,w,h] of [[-18,-13,6,13],[-17,-28,4,5],[5,-15,5,7],[18,-15,5,7]]){
      for(let k=0;k<w;k+=1.48)trace(a+k,b,a+k,b+h,dark,1.02,1.46,.17);
      if(b!==-13)trace(a+1,b+1,a+1,b+h-1,'#ffdb87',.73,1.4,.06);
    }
    shadow(add,x,y,54*s,'#776632');
    add(x,48*s+5,()=>{
      ctx.translate(0,y);ctx.scale(s*side,s);
      ctx.fillStyle='white';ctx.fill(wall);ctx.fill(tiles);draw();
    });
  }
  // The foreground opens onto the beach. Farther from the centre of the
  // bay the foreshore rises slowly into scrub, hiding the ends of the water.
  function dunes(u){
    return mix(crest(u),191+2*sin(33*u+.7),beach(u));
  }
  // Build a small library of point-printed vegetation once. Reuse the
  // transparent prints at different sizes for densely overlapping stands.
  function printPlant(species,index){
    const tile=document.createElement('canvas'),res=species==='fern'?1.5:3;
    tile.width=136*res;tile.height=108*res;
    const base=ctx;
    ctx=tile.getContext('2d',{willReadFrequently:true});
    ctx.scale(res,res);
    ctx.translate(68,98);
    const stamp=(_x,_width,paint)=>paint();
    if(species==='broad'){
      tree(stamp,0,0,rand(67,86),false,true,true);
    }else if(species==='pine'){
      fir(stamp,0,0,rand(72,92),index%2?'#15505a':'#296169',index%2?'#6b9783':'#8bb9b5',true);
    }else if(species==='palm'){
      palm(stamp,0,0,rand(54,67),true);
    }else if(species==='fern'){
      fronds(stamp,0,0,rand(48,60),index<2);
    }else{
      // A lower canopy of shaded leaves, trailing vines, and light on
      // the outermost clusters. Most of the light falls from the left.
      const ink=cloud();
      const palette=index<2?['#092f30','#104635','#34743a','#9db444']:['#092e38','#1a4848','#40705c','#8da47c'];
      for(let j=0;j<17;j++){
        const x=rand(-38,38),h=rand(21,48)-abs(x)*.28;
        ink.trace(x*.48,0,x,-h,palette[0],1.22,2,.64);
        const w=rand(8,21);
        for(let k=0;k<103;k++){
          const a=rand(0,TAU),r=Math.sqrt(rand());
          const u=r*cos(a),v=r*sin(a);
          const light=rand()-.36*u-.46*v;
          const rim=light>1.46?(index<2?'#f1ce57':'#c8e1de'):palette[light<.58?0:light<1?1:light<1.29?2:3];
          ink.dot(x+w*u,-h+v*w*.52,rand(.53,1.12),rim);
        }
      }
      ink.draw();
    }
    ctx=base;
    return (add,x,y,s,alpha=1)=>add(x,s*68,()=>{
      ctx.globalAlpha=alpha;
      ctx.drawImage(tile,-68*s,y-98*s,136*s,108*s);
    });
  }
  const forestSeed=seed,flora={};
  for(const species of ['broad','pine','palm','fern','shrubs']){
    flora[species]=Array.from({length:4},(_,i)=>printPlant(species,i));
    if(due())await breathe();
  }
  seed=forestSeed;
  function stands(add,L,layer){
    const plant=(species,x,y,s,a,offset=0,n=4)=>{
      const depth=layer===0?.50:layer===1&&species!=='shrubs'?.72:1;
      flora[species][offset+floor(rand()*n)](add,x,y,s,a*depth);
    };
    for(const biome of [4,7]){
      const tropical=biome===4;
      const start=(biome-.7)*L/N,end=(biome+.7)*L/N;
      for(let x=start;x<end;x+=rand(11,26)){
        const u=x*N/L,density=smooth(.06,.95,weights(u)[biome]);
        if(rand()>density)continue;
        const canopy=.93+.19*cos(period(u,27))+.13*sin(period(u,47));
        const scale=.36+.64*density, h=scale*canopy;
        const offset=tropical?0:2;
        if(layer===0){
          const y=dunes(u)+5;
          if(tropical){
            plant('broad',x,y,min(rand(.95,1.56)*h,(y-8)/92),.83);
            if(rand()<.64)plant('palm',x-7,y,min(rand(1.05,1.83)*h,(y-8)/88),.9);
          }else{
            plant('pine',x,y,min(rand(.84,1.62)*h,(y-7)/92),.91);
            plant('pine',x+10,y,rand(.64,1.13)*h,.85);
          }
        }else if(layer===1){
          const y=slope(x)-9;
          if(tropical){
            plant('broad',x,y,rand(.85,1.51)*h,.92);
            if(rand()<.66)plant('palm',x+17,y,min(rand(1.16,1.93)*h,(y-7)/88),1);
          }else{
            plant('pine',x,y,min(rand(1.09,1.87)*h,(y-7)/92),1);
            plant('pine',x-8,y,rand(.78,1.38)*h,.92);
          }
          plant('shrubs',x,y,rand(.77,1.54)*h,1,offset,2);
        }else{
          const y=229+5*sin(.043*x);
          plant('fern',x,y,rand(.39,.81)*h,1,offset,2);
          if(rand()<.68)plant('fern',x+11,y+9,rand(.29,.63)*h,.96,offset,2);
        }
      }
    }
  }
  const grove=await plane(9200,async (add,scatter,mask,L)=>{
    mask(dunes,205);
    await scatter(({dot},start,end)=>{
      for(let x=start;x<end;x+=rand(1.04,1.99)){
        const u=x*N/L,w=weights(u),[,c,d,,,p,f]=w;
        const y=crest(u),z=x-start;
        const reveal=1-beach(u);
        const shift=dunes(u)-y;
        const landDot=(dx,b,r,tone)=>dot(dx,b+shift,r*reveal,tone);
        const color=palette(w,[0x87adad,0x6abcd1,0xd7833c,0xb28c3e,0x448c65,0x6e984e,0xcf9c33,0x56897e]);
        landDot(z,y+rand(-.93,.93),rand(.57,1.13),color);
        if(p>.02 && f>.02){
          // Interleave individual marks instead of switching whole columns.
          const edge=p+.075*sin(x*.039)+.045*cos(x*.083);
          const weight=b=>smooth(.08,.92,edge+.12*sin(b*.083+x*.015));
          terrace((a,b,r,c)=>dot(a,b,r*weight(b),c),x,z,y);
          crops((a,b,r,c)=>dot(a,b,r*(1-weight(b)),c),x,z,y);
        }else if(p>.02 && rand()<smooth(.02,.67,p))terrace(dot,x,z,y);
        else if(f>.02 && rand()<smooth(.02,.66,f))crops(dot,x,z,y);
        else {
          const clump=sin(x*.032)+sin(x*.075)*.39;
          for(let j=y+2;j<194;j+=rand(2.8,9.4)){
            if(rand()<.29+.27*d+.27*clump)landDot(z+rand(-1,1),j,rand(.6,1.13),color);
          }
          if(c>.18 && rand()<c)landDot(z,y-2.45+sin(.147*x),rand(.7,1.28),'#ffffff');
        }
      }
    });
    stands(add,L,0);
    seed=1341;
    // Small stands of trees, separated by clearings, keep the skyline varied.
    for(let x=0;x<L;x+=rand(7,18)){
      if(due())await breathe();
      const u=x*N/L,[m,,,a,t,p,f,r]=weights(u);
      const y=dunes(u),group=.78+.24*sin(x*.022)+.16*sin(x*.054);
      const h=(m*53+r*94)*rand(.49,1.2)*group;
      if(h>11 && rand()<.94)
        fir(add,x,y+4,h,r>m?'#659288':'#7394a2',r>m?'#a1c4ae':'#aac8cf',true);
      else if(t>.12 && rand()<t*.41)
        tree(add,x,y+3,rand(44,99)*group*t,false,true,true);
      else if(a>.22 && rand()<.12)tree(add,x,y+3,rand(22,45)*a,true,true);
      else if(p+f>.16 && group>.91 && rand()<.27)
        fir(add,x,y+2,rand(13,31)*(p+f),'#477d5e','#82a762',true);
    }
    for(const [dx,s,side] of [[-422,.45,1],[-394,.67,-1],[-147,.59,-1],[-111,.9,1],[192,1.03,1],[239,.65,-1],[488,.66,-1]]){
      const x=6900+dx;
      house(add,x,crest(x/1150)+4+s*7,s,side===1?'#b8472f':'#cf6736',side);
    }
    // Hedges around the farmsteads have breaks for the field entrances.
    for(const [start,length] of [[-214,39],[-73,51],[88,62],[270,63],[407,34]]){
      const hedge=cloud();
      for(let i=0;i<length;i+=1.38){
        const y=crest(6+(start+i)/1150)+5;
        const h=6+2.2*sin(i*.43)+rand(-1,1);
        for(let j=0;j<h;j+=1.68)
          hedge.dot(i+rand(-.38,.38),y-j,rand(.67,1.31),j>h*.63?'#879b43':'#476942');
      }
      add(6900+start,length+3,hedge.draw);
    }
    for(const [dx,radius] of [[-302,5],[-272,6],[12,6],[44,5],[353,6]]){
      const bale=cloud();
      const y=crest(6+dx/1150)+29+rand(-5,4);
      for(let j=0;j<100;j++){
        const t=rand(0,TAU),r=radius*Math.sqrt(rand());
        const dx=r*cos(t),dy=r*sin(t);
        bale.dot(dx,y+dy,.91,dy>radius*.57?'#9a551e':r>radius*.78?'#bd7b30':'#f3c95b');
      }
      add(6900+dx,12,bale.draw);
    }
  });
  const meadow=await plane(lap,async (add,scatter,mask,L)=>{
    seed=8129;
    mask(bank,218);
    await scatter((ink,start,end)=>{
      const {dot}=ink;
      for(let x=start;x<end;x+=rand(1.9,3.85)){
        const u=x*N/L,w=weights(u),[m,c,d,a,t,p,f,r]=w;
        const y=bank(u),bottom=slope(x)-7,z=x-start;
        const color=palette(w,grass),light=palette(w,[0x87ac8c,0xe7ba79,0xe69244,0xd9a842,0x8aba54,0xa4bd47,0xffcf4c,0x7ea267]);
        const group=.51+.27*sin(x*.081)+.24*sin(.033*x)+.14*sin(x*.22);
        for(let j=y;j<bottom;j+=rand(2.65,8.29)){
          if(rand()>.21+group*.8)continue;
          dot(z+rand(-1.9,1.9),j+rand(-1.5,1.5),rand(.59,1.23),rand()<.35?light:color);
        }
        if(rand()<c*.95)dot(z,y+rand(-3,0),rand(.75,1.34),'#d8b17d');
        if(rand()<group*(.16*m+.83*a+.52*r+.38*p+.52*t+.71*f)){
          grassClump(ink,z,bottom-rand(0,6),rand(6,20)*(.6*m+a+r+.68*p+.95*t+f),color,light);
        }
        if(group>.56 && rand()<.13*(m+p+f)){
          dot(z,bottom-rand(6,15),1.62,rand()<.58?'#e46643':'#fffdfa');
        }
      }
    });
    const saved=seed;
    stands(add,L,1);
    seed=saved;
    // Openings on the verge let the background pass through the canopy.
    for(let x=16;x<L;x+=rand(23,57)){
      if(due())await breathe();
      const u=x*N/L,[m,,,,t,p,f,r]=weights(u);
      const wave=sin(.023*x)+.57*sin(.045*x);
      const y=slope(x)-9;
      if(rand()<m*(.52+.32*wave)+r*(.79+.21*wave)){
        const h=rand(44,90)*m+rand(89,160)*r;
        if(h<22)continue;
        if(rand()<r*.32)tree(add,x,y,h,false);
        else fir(add,x,y,h,r>m?'#092e39':'#244b50',m>r?'#668a7b':'#779d82');
      }else if(rand()<t*(.58+.24*wave)){
        const h=rand(94,160)*(.52+.48*t);
        tree(add,x,y,h,false,false,true);
      }else if(f>.3 && rand()<f*.115){
        tree(add,x,y,rand(28,56)*f,false);
      }else if(p>.18 && wave>.88 && rand()<p*.27){
        fir(add,x,y,rand(17,44),'#29533e','#789e48');
      }
    }
    const coastSeed=seed;
    for(const [x,y,h,lean,coconut] of [
      [807,205,58,-9,false],[873,215,121,35,true],[907,209,81,26,false],
      [1591,211,68,-22,false],[1661,218,113,-39,true],
      [2039,209,84,8,true],[2110,208,56,-15,false],[2166,213,107,19,true]
    ])shorePalm(add,x,y,h,lean,coconut);
    seed=coastSeed;
    for(const [x,h] of [[3830,40],[4030,74],[4360,100],[4590,52],[4840,86],[5040,49],[5220,63]])
      tree(add,x,slope(x)-10,h,true);
    for(const [x,h] of [[5440,66],[5570,104],[5790,123],[5864,90],[6075,109],[6264,120],[6367,75],[6600,99]])
      palm(add,x,slope(x)-10,h);
    for(let x=0;x<L;x+=rand(13,37)){
      if(due())await breathe();
      const w=weights(x*N/L),t=w[4],r=w[7];
      if(rand()<(t*.81+r*.6)*(.87+.36*sin(x*.034)))
        fronds(add,x,slope(x)-8,rand(12,41)*(t+r*.81),t>r);
    }
    // Lighter clearings interrupt the low understory. Dune ripples and
    // the fields taper into it instead of meeting a straight lower edge.
    await scatter((ink,start,end)=>{
      for(let x=start;x<end;x+=rand(1.1,2.7)){
        const u=x*N/L,w=weights(u),z=x-start;
        const [m,c,d,a,t,p,f,r]=w;
        const lit=palette(w,[0xa4b4a1,0xdcb485,0xe59854,0xd8b050,0x86b352,0xb6bf5a,0xe5b652,0x91b094]);
        const dark=palette(w,grass);
        const edge=242+7*sin(.037*x)+3*sin(.082*x);
        for(let j=194+rand(0,6);j<edge;j+=rand(2.25,5.62)){
          const cover=sin(.037*x+.105*j)+.48*sin(.092*x-.053*j);
          if(rand()>.44+.27*cover+.16*(t+r)-.13*c)continue;
          ink.dot(z+rand(-.76,.76),j,rand(.63,1.29)*(1-.39*smooth(228,edge,j)),rand()<.38?dark:lit);
        }
        if(c+d>.2){
          for(let j=0;j<3;j++){
            const line=203+10*j+6*sin(x*.017+j*.85)+2.9*sin(x*.042+.5*j);
            if(sin(.036*x+j*4)>rand(-.36,.93))
              ink.dot(z,line+rand(-1.35,1.35),rand(.68,1.11)*(c+d),j%2?dark:lit);
          }
        }
        if(rand()<(.08*m+.13*a+.16*t+.11*p+.15*f+.18*r)*(.64+.54*sin(.063*x))){
          grassClump(ink,z,rand(209,236),rand(5,15),dark,lit);
        }
      }
    });
  });
  function pebbles(ink,z,y,size,lit,shade){
    const n=ceil(size*size*.71);
    for(let i=0;i<n;i++){
      const a=rand(0,TAU),t=Math.sqrt(rand()),dx=t*cos(a),dy=t*sin(a);
      ink.dot(z+size*dx,y+.55*size*dy,rand(.64,1.17),dy+.56*dx<-.14?lit:shade);
    }
  }
  const near=await plane(12800,async (add,scatter,mask,L)=>{
    seed=239;
    await scatter((ink,start,end)=>{
      for(let x=start;x<end;x+=rand(1.58,4.15)){
        const u=x*N/L,w=weights(u),[m,c,d,a,t,p,f,r]=w,z=x-start;
        const dark=palette(w,grass);
        const lit=palette(w,[0x96ac7b,0xe3be81,0xe7a154,0xd4ab49,0x78a738,0xadc854,0xd6a336,0x75a371]);
        const bank=.51+.31*sin(period(u,38))+.22*cos(period(u,99));
        const y=235+7*sin(period(u,46))+3*cos(period(u,105));
        // Dense patches give way to isolated flecks, then to white paper.
        for(let i=0;i<5;i++){
          const h=rand(-8,14);
          if(rand()>(.3+.64*bank)*(1-smooth(2,14,h)))continue;
          ink.dot(z+rand(-1.2,1.2),y+h,rand(.68,1.39),rand()<.54?dark:lit);
        }
        if(rand()<.15*(m+c+.54*d+.45*r))
          pebbles(ink,z,y+rand(-2,4),rand(2.1,5.2),c>.42?'#e0caa6':lit,c>.42?'#879795':dark);
        if(bank>.39 && rand()<.42*(1-.79*c-.89*d)){
          const h=rand(7,15)*(.83+.24*bank);
          grassClump(ink,z,y+2,h,dark,lit);
          if(rand()<.35*(p+f+m+a)){
            const flower=f>.45?'#bc593d':m>.4?'#827097':'#db943b';
            ink.dot(z+1,y+1-h,1.63,flower,.86);
          }
        }
      }
    });
    const saved=seed;
    stands(add,L,2);
    seed=saved;
    // Tussocks, low ferns and clumps of beach grass follow the grain
    // of the terrain, leaving clear intervals in front of each vista.
    for(let x=0;x<L;x+=rand(24,61)){
      if(due())await breathe();
      const u=x*N/L,w=weights(u),[m,c,d,a,t,p,f,r]=w;
      const y=240+5.5*sin(period(u,46)),h=rand(12,23);
      if(rand()<.8*(r+t))fronds(add,x,y,h,t>r);
      else if(rand()<.72*(a+f+c+p)+.21*d){
        const ink=cloud();
        const gold=palette(w,[0x8ca259,0xc8a05e,0xbf783f,0xc89a3a,0x779c50,0x8daf47,0xd3a339,0x7d9569]);
        for(let j=-3;j<=3;j++){
          const dx=2.33*j+2.2,b=y-h*rand(.65,1.09)*(1-.055*abs(j));
          ink.trace(j*.78,y,dx,b,gold,.85,2.04,.46,-1.08);
          if(f+a+p>.5)for(let k=0;k<3;k++)
            ink.dot(dx+k*.26,b-1.43*k,rand(.79,1.18),'#d39b35',.9);
        }
        add(x,16,ink.draw);
      }
    }
  });
  // Small landmarks have their own stipple patterns. Sample them once
  // so their surfaces don't sparkle or change as the camera passes.
  function speckle(d,color,r,step){
    const path=new Path2D(d);
    const ink=cloud();
    for(let y=-39;y<=6;y+=step){
      for(let x=-38;x<=36;x+=step){
        const a=x+rand(-.23,.23),b=y+rand(-.23,.23);
        if(ctx.isPointInPath(path,a,b))ink.dot(a,b,r*rand(.87,1.12),color);
      }
    }
    return ink.draw;
  }
  const sun=cloud();
  for(let i=0;i<660;i++){
    const a=rand(0,TAU),r=Math.sqrt(rand())*24.5;
    sun.dot(cos(a)*r,sin(a)*r,rand(.59,1.24),rand()<.47?'#ffb73e':'#ffda72');
  }
  const solarX=(v,angle)=>v*(.67+.085*cos(angle));
  function sky(u,v,angle){
    const [,c,d,a,t,p,f,r]=weights(u);
    if(c+d+a+t+p+f+r>0){
      ctx.save();ctx.globalAlpha=.56*c+.97*d+.82*a+.22*t+.45*p+.7*f+.12*r;
      ctx.translate(solarX(v,angle),66-10*sin(angle)-23*p-8*f);
      sun.draw();ctx.restore();
    }
    if(c>.01){
      ctx.globalAlpha=c;ctx.fillStyle='#456d81';ctx.beginPath();
      for(let j=0;j<3;j++){
        const x=v*.48+j*31-(u-1)*300,y=50+abs(1-j)*12+2*sin(angle*5+j);
        for(let k=-4;k<=4;k++){
          const t=abs(k)/4;
          point(x+k*2.3,y-3.1*sin(t*PI)+3*t*sin(angle*27+j),.99);
        }
      }
      ctx.fill();ctx.globalAlpha=1;
    }
  }
  const hull=speckle('M-18 0 Q-13 6 -8 6 L8 6 Q13 6 18 0Z','#365d75',.98,1.98);
  const sail=speckle('M0 -30 Q15 -16 14 -3 L0 -3 Z','#78a5af',.82,2.28);
  const jib=speckle('M-4 -22 Q-7 -11 -16 -3 L-4 -3 Z','#d76f4e',.95,2.18);
  const canvasSails=new Path2D('M0 -30 Q15 -16 14 -3 L0 -3 Z M-4 -22 Q-7 -11 -16 -3 L-4 -3 Z');
  function surf(u,v,angle){
    const c=weights(u)[1];if(c<.01)return;
    const lights=highlights(),sunX=solarX(v,angle),left=u*seaScale-anchor*v;
    for(const {x,y,j,depth,opacity,warmth} of facets){
      const sx=x-left;
      if(sx< -6 || sx>v+6)continue;
      const swell=sin(.052*x+1.72*j-angle*38);
      const ripple=cos(.149*x-2.1*j+angle*57);
      // The path of the sun fans out as it approaches the beach. Neighbouring
      // points brighten together on the same crest, then subside into its trough.
      const reflection=1-smooth(12,89+142*depth,abs(sx-sunX));
      const pulse=smooth(.07-.32*reflection,.93,.68*swell+.32*ripple);
      const size=opacity*pulse*(1.39+.8*depth+1.19*reflection);
      const light=sx+.86*ripple,height=y+.77*swell;
      const warm=smooth(warmth-.18,warmth+.18,reflection);
      lights.catchLight(light,height,size*(1-warm),false,true);
      lights.catchLight(light,height,size*warm,true,true);
    }
    for(const {x,y,t,f} of curlLight){
      const sx=x-left;
      if(sx< -4 || sx>v+4)continue;
      const pulse=sin(17*t-angle*45+f*3.2)+.35*sin(42*t+angle*22-f*8);
      lights.catchLight(sx,y,1.66*smooth(.51,1.35,pulse),false);
    }
    ctx.globalAlpha=c;lights.draw();
    ctx.fillStyle='#31899e';ctx.beginPath();
    for(let i=0;i<63;i++){
      const a=mod(i*.381966+u*.12,1),x=v*a;
      const world=u*seaScale+x-anchor*v;
      const y=horizon+5+mod(i*17,41)+1.05*sin(angle*38+i);
      const fade=smooth(0,6,y-inlet(world))*(1-smooth(-9,-3,y-waterline(world)));
      if(!fade)continue;
      for(let j=0;j<4;j++)point(x+3*j,y+1.13*sin(i+angle*20+j*.72),fade*(.92+.16*sin(angle*26+i)));
    }
    ctx.fill();ctx.save();
    ctx.translate(v*anchor+120-(u-1)*seaScale,144+1.4*sin(angle*16));
    ctx.rotate(.05*sin(angle*17));
    ctx.fillStyle='white';
    ctx.fill(canvasSails);
    hull();sail();jib();
    ctx.fillStyle='#3a6577';ctx.beginPath();
    for(let y=-32;y<0;y+=2.3)point(-2,y,.96);
    ctx.fill();ctx.restore();ctx.globalAlpha=1;
  }
  function wind(u,v,angle){
    ctx.fillStyle=palette(weights(u),air);
    ctx.globalAlpha=.78;ctx.beginPath();
    for(let i=0;i<71;i++){
      const a=mod(i*.61803399+angle*4/TAU,1),f=sin(a*PI);
      const x=v*a,y=47+13*sin(a*7-angle*9)+sin(i*14.7+angle*13)*10+cos(i)*8
          +2.25*f*sin(i*.73+angle*23-a*11);
      const dir=.16*cos(a*7-angle*9)+.18*sin(i+angle*7);
      const r=(.98+.32*sin(i*11))*f;
      point(x,y,r);
      const tips=r*.68*smooth(.43,.77,r);
      if(tips)for(const side of [-1,1])point(x-2.65*r,y+(side*1.57-2.65*dir)*r,tips);
    }
    ctx.fill();ctx.globalAlpha=1;
  }

  // The plant rotates as one dry skeleton. Cache its dotted branches and
  // contact shadow so their texture stays fixed throughout a bounce.
  function burr(){
    const bush=cloud(),shade=cloud();
    for(let i=0;i<18;i++){
      const a=i*2.4, length=rand(13,19), bend=rand(-.93,.93);
      const ink=i%4===0?'#c9843f':i%3===0?'#a35c2a':'#75431d';
      let x=rand(-3,3),y=rand(-3,3);
      for(let j=1;j<=4;j++){
        const f=a+bend*j/4,r=length*j/4,dx=r*cos(f),dy=r*sin(f);
        bush.trace(x,y,dx,dy,ink,.86,1.9,.24);
        if(j>1){
          const t=f+(i%2?1:-1)*(j===4?1.7:.89);
          const w=rand(3,7);
          bush.trace(x,y,x+w*cos(t),y+w*sin(t),j===4?'#cc9047':ink,.72,1.84,.19);
        }
        x=dx;y=dy;
      }
    }
    // Pale, curled outer twigs bind the spokes into a loose rolling ball.
    for(let i=0;i<16;i++){
      const start=i*2.4,r=rand(12,17), arc=rand(.52,1.36);
      for(let t=0;t<arc;t+=.125){
        const a=start+t, d=r+rand(-.42,.42)+2*sin(t*PI/arc);
        bush.dot(d*cos(a),d*sin(a),rand(.62,.99),i%3?'#9a5829':'#d69952');
      }
    }
    for(let i=0;i<38;i++)shade.dot(rand(-17,17),rand(-1.8,1.8),rand(.55,1.13),'#944e28');
    return {plant:bush.draw,shadow:shade.draw};
  }
  const tumbleweeds=[[26.7,158,1.03,224],[30.6,182,.65,207],[39.4,166,.86,217]].map(
    ([start,speed,size,y])=>({start,speed,size,y,...burr()}));
  function tumble(time){
    for(const {start,speed,size,y,plant,shadow} of tumbleweeds){
      const t=time-start;
      if(t<0 || t>(view+80)/speed)continue;
      // Ground scrolls left at 100 units/s. Roll only by the additional
      // distance travelled relative to it. Slow briefly in the hollows.
      const travel=(speed-100)*t+6*sin(2.4*t);
      const x=view+40-100*t-travel, turn=travel/(16*size);
      const ground=y+3*sin(.026*travel)+1.4*sin(.071*travel);
      const bounce=(1.4+5.6*(.5+.5*sin(turn*.61))**3)*abs(sin(turn*1.42));
      ctx.save();ctx.translate(x,ground);ctx.scale(size,size);
      ctx.globalAlpha=.59-bounce*.047;shadow();
      ctx.fillStyle='#ca8039';ctx.beginPath();
      for(let i=0;i<22;i++){
        const v=mod(i*.618+t*.86,1);
        point(8+v*64, -v*(6+6*sin(i*18))-2*sin(v*PI),1.17*(1-v));
      }
      ctx.fill();ctx.globalAlpha=1;
      ctx.translate(0,-16-bounce);ctx.rotate(-turn);plant();ctx.restore();
    }
  }

  // A few free particles cross the anchored stipples. Separate velocities
  // and slow gusts give the impression of depth without moving the camera.
  const motes=Array.from({length:124},(_,i)=>({
    phase:rand(0,TAU),z:rand(),home:rand(),cycles:5+i%5,rate:13+i%11
  }));
  function airborne(u,angle){
    const w=weights(u),[snow,sea,sand,grass,rain,terraces,fields,firs]=w;
    const forest=rain+firs, seeds=terraces+fields+grass;
    const lights=highlights();
    ctx.save();
    ctx.fillStyle=palette(w,[0x6693ae,0x64afbd,0xd48b3e,0xbd852d,0xf5bf37,0x90ad47,0xd39e2e,0x90b445]);
    ctx.globalAlpha=.75-.31*sea;
    ctx.beginPath();
    for(const {phase,z,home,cycles,rate} of motes){
      const f=angle*rate+phase;
      const x=mod(home-angle*cycles/TAU,1)*(view+50)-25+12*sin(f);
      const lift=sin(x*.017+angle*9)+.64*cos(x*.032-angle*16);
      const drift=mod(phase/TAU+angle*6/TAU,1);
      const snowY=19+188*drift;
      const flutter=lift*(6+5*z)+7*sin(f)+3*cos(f*2+z);
      const y=200-(94-54*sand-33*grass)*z*z+flutter;
      const size=(.63+.72*z)*(.73+.27*sin(f+lift));
      if(snow>.01){
        const flake=size*snow*sin(PI*drift);
        if(flake>.2)point(x,snowY+flutter,flake);
      }
      const radius=size*(1-.85*snow)*(1-.37*sea);
      if(radius<.22)continue;
      point(x,y,radius);
      if(seeds>.04 && z>.72){
        point(x+2.1,y-1.3*cos(f),.81*seeds*radius);
        point(x+3.9,y-2.6*cos(f),.53*seeds*radius);
      }
      // Fireflies briefly catch the eye in clearings between trees.
      const pulse=smooth(.22,1,sin(f+z*23));
      lights.catchLight(x,y,radius*pulse*(2.52*forest+1.24*snow+seeds),forest+seeds>.3);
    }
    ctx.fill();ctx.globalAlpha=1;lights.draw();ctx.restore();
  }

  // Scatter light in a few slits between branches. Thousands of translucent
  // dots are printed once. Thicker pools near the ground fall behind the ferns.
  function shaft(silver){
    const sheet=document.createElement('canvas');
    sheet.width=284;sheet.height=456;
    const base=ctx;
    ctx=sheet.getContext('2d',{willReadFrequently:true});
    ctx.scale(2,2);ctx.translate(71,0);
    const flecks=cloud();
    const colors=silver?['#def8ff59','#daf5ffad','#f9feffda']:['#fff1a84d','#ffe284a1','#fff7d6e3'];
    for(let i=0;i<3400;i++){
      const depth=rand(),v=depth*217;
      const dx=(rand()+rand()+rand()-1.5)*(6+depth*28);
      const fade=smooth(.02,.28,depth)*(1-smooth(.77,.98,depth));
      const f=rand();
      flecks.dot(dx,v,rand(.54,1.19)*Math.sqrt(fade),colors[f<.7?0:f<.94?1:2]);
    }
    for(let i=0;i<910;i++){
      const f=rand(.1,.94),q=rand();
      const dx=(rand()+rand()-1)*(.9+f*7) + f*(q>.38?-8:9);
      flecks.dot(dx,217*f,rand(.56,1.14)*sin(f*PI),colors[i%3]);
    }
    for(let i=0;i<165;i++)flecks.dot((rand()+rand()-1)*55,rand(196,208),rand(.53,1.07),colors[i%3]);
    flecks.draw();
    ctx=base;
    return sheet;
  }
  const beams=[shaft(false),shaft(true)];
  // Silvery diffuse patches alternate with warm, brighter shafts. The
  // base of each beam travels with the stand of trees casting its shadow.
  function canopyLight(u,angle){
    const forest=weights(u),amount=forest[4]+forest[7];
    if(amount<.015)return;
    const lights=highlights();
    const left=u*lap/N-view*anchor;
    ctx.save();
    for(let i=floor((left-90)/225);i<=(left+view+200)/225;i++){
      const x=i*225+69*sin(4.7*i)-left, tilt=.50+.09*cos(i*2.16)+.022*sin(angle*9+i);
      const glimmer=.72+.17*sin(i+angle*14)+.10*cos(angle*21-2*i);
      const power=amount*glimmer, silver=i%2===0;
      ctx.save();
      ctx.translate(x,0);ctx.transform(1,0,-tilt,1,0,0);
      ctx.globalAlpha=power;
      ctx.drawImage(beams[silver?1:0],-71,0,142,228);
      ctx.globalAlpha=.59*power;
      ctx.drawImage(beams[silver?1:0],5,5,59,211);
      ctx.restore();
      for(let k=0;k<28;k++){
        const phase=k*132.38+i*3.6;
        const y=117+72*sin(phase)+6*sin(angle*17+phase);
        const dx=x-tilt*y+19*cos(1.21*phase)+4*sin(angle*34+k);
        const pulse=smooth(.04,.98,sin(angle*24+phase));
        lights.catchLight(dx,y,power*pulse*(1.46+.81*cos(phase)),!silver);
      }
    }
    ctx.globalAlpha=1;lights.draw();ctx.restore();
  }

  // Layout never changes the visible panorama. Zoom and display
  // changes affect the drawing resolution only, including while paused.
  let initialized=false;
  function resize(){
    const w=canvas.getBoundingClientRect().width;
    if(!w)return;
    const width=min(W*3,max(1,Math.round(w*(window.devicePixelRatio||1))));
    if(canvas.width!==width || !initialized){
      initialized=true;
      px=width/W;
      canvas.width=width;canvas.height=Math.round(H*px);
      render();
    }
  }
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const scene=new URLSearchParams(location.search).get('scene');
  const scenes=new Map([['coast',11],['desert',30],['savanna',45],['rainforest',60],
    ['terraces',75],['farmland',90],['forest',105]]);
  let paused=reduce.matches,visible=true,elapsed=scenes.get(scene)||0,last=null,frame;
  function render(){
    ctx=screen;
    ctx.setTransform(px,0,0,px,0,0);
    ctx.fillStyle='white';ctx.fillRect(0,0,view+2,H+2);
    const u=(elapsed%duration)*N/duration,angle=u*TAU/N;
    sky(u,view,angle);
    mountains(u);sea(u);surf(u,view,angle);wind(u,view,angle);
    grove(u);meadow(u);tumble(elapsed);canopyLight(u,angle);near(u);
    airborne(u,angle);
  }
  // On high refresh displays skip redundant paints, using real elapsed
  // time so the journey takes the same time at 60 Hz and 120 Hz.
  let interval=0;
  function run(now){
    frame=requestAnimationFrame(run);
    if(last!==null && now-last<10)return;
    if(last!==null && now>last){
      const dt=min(33,now-last);
      interval=interval?mix(interval,dt,.25):dt;
      // Linger a little on the longer shore, easing both approaches.
      const coast=smooth(5,11,elapsed)*(1-smooth(20,25,elapsed));
      elapsed=(elapsed+interval*.001*(1-.18*coast))%duration;
      render();
    }
    last=now;
  }
  function sync(){
    cancelAnimationFrame(frame);last=null;interval=0;
    pause.dataset.paused=String(paused);
    pause.title=document.documentElement.lang.startsWith('zh')?(paused?'播放风景动画':'暂停风景动画'):(paused?'Play animation':'Pause animation');
    pause.setAttribute('aria-label',pause.title);
    if(!paused && visible && !document.hidden)frame=requestAnimationFrame(run);
  }
  for(const layer of [mountains,sea,grove,meadow,near])await layer.prime(elapsed*N/duration);
  pause.disabled=false;
  paused=reduce.matches;
  canvas.addEventListener('contextrestored',render);
  pause.addEventListener('click',()=>{paused=!paused;sync()});
  document.addEventListener('visibilitychange',sync);
  reduce.addEventListener('change',()=>{paused=reduce.matches;sync()});
  new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  new IntersectionObserver(([e])=>{visible=e.isIntersecting;sync()}).observe(canvas);
  new ResizeObserver(resize).observe(canvas.parentElement);
  window.addEventListener('resize',resize);
  function trackScale(){
    const resolution=matchMedia('(resolution: '+window.devicePixelRatio+'dppx)');
    resolution.addEventListener('change',()=>{resize();trackScale()},{once:true});
  }
  trackScale();
  resize();sync();
})();
