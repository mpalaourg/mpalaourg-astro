type Line = {name:string;year:number;color:string;races:string[];points:number[];leaders?:string[]};

export function comparisonChart(root:HTMLElement,lang:string) {
  const svg=root.querySelector<SVGSVGElement>('[data-plot]')!;
  const cursor=root.querySelector<HTMLInputElement>('[data-cursor]')!;
  const readout=root.querySelector<HTMLElement>('[data-readout]')!;
  const legend=root.querySelector<HTMLElement>('[data-legend]')!;
  let draw=()=>{};
  const observe=new ResizeObserver(()=>draw());
  observe.observe(svg);
  return (lines:Line[],progress:boolean,title:string)=>{
    const rounds=Math.max(...lines.map(line=>line.points.length));
    const maxX=progress?100:rounds;
    const minX=progress?0:1;
    const peak=Math.max(1,...lines.flatMap(line=>line.points));
    const unit=peak<=20?1:peak<=100?5:peak<=400?10:25;
    const maxY=Math.ceil(peak/(unit*4))*unit*4;
    cursor.min=String(minX);
    cursor.max=String(maxX);
    cursor.value=String(maxX);
    svg.setAttribute('aria-label',title);
    legend.replaceChildren();
    for(const line of lines) {
      const item=document.createElement('span');
      item.style.setProperty('--team',line.color);
      item.textContent=String(line.year)+(line.leaders?'':' · '+line.name);
      legend.appendChild(item);
    }
    function add(tag:string,attrs:Record<string,string|number>,label='') {
      const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [key,value] of Object.entries(attrs)) el.setAttribute(key,String(value));
      el.textContent=label;
      svg.appendChild(el);
      return el;
    }
    draw=()=>{
      const w=svg.clientWidth,h=svg.clientHeight;
      if(!w||!h) return;
      const left=34,right=w-19;
      const x=(value:number)=>left+(right-left)*(value-minX)/(maxX-minX);
      const y=(value:number)=>h-28-(h-42)*value/maxY;
      const at=(l:Line,i:number)=>progress?(i+1)*100/l.points.length:i+1;
      svg.replaceChildren();
      svg.setAttribute('viewBox','0 0 '+w+' '+h);
      for(let i=0;i<=4;i++) {
        const val=i*maxY/4;
        add('line',{x1:left,x2:right,y1:y(val),y2:y(val),stroke:'var(--line)'});
        add('text',{x:left-7,y:y(val)+4,'text-anchor':'end'},String(val));
        const tick=progress?25*i:Math.round(1+i*(maxX-1)/4);
        add('text',{x:x(tick),y:h-6,'text-anchor':'middle'},String(tick)+(progress?'%':''));
      }
      for(const [j,l] of lines.entries()) {
        // Between race weekends the last completed round remains the official score.
        const coords=l.points.flatMap((v,i)=>{
          const px=x(at(l,i));
          const point=px+','+y(v);
          return progress && i>0 ? [px+','+y(l.points[i-1]),point] : [point];
        }).join(' ');
        if (j && lines[0].color===l.color) {
          add('polyline',{points:coords,fill:'none',stroke:'var(--paper)','stroke-width':6,'stroke-dasharray':'7 4'});
        }
        add('polyline',{points:coords,fill:'none',stroke:l.color,'stroke-width':j?2.75:3,
          'stroke-linejoin':'round','stroke-dasharray':j?'7 4':'none'});
      }
      const guide=add('line',{y1:10,y2:y(0),stroke:'currentColor',opacity:.45,'stroke-dasharray':'3 3'});
      const dots=lines.map(l=>add('circle',{fill:l.color,r:4.5,stroke:'var(--paper)','stroke-width':1.5}));
      function inspect() {
        const v=cursor.valueAsNumber;
        guide.setAttribute('x1',String(x(v)));
        guide.setAttribute('x2',String(x(v)));
        readout.replaceChildren();
        lines.forEach((l,j)=>{
          const index=progress?Math.floor(v*l.points.length/100)-1:v-1;
          const item=document.createElement('div');
          const exists=index>=0 && index<l.points.length;
          dots[j].setAttribute('visibility',exists?'visible':'hidden');
          if(exists) {
            dots[j].setAttribute('cx',String(x(v)));
            dots[j].setAttribute('cy',String(y(l.points[index])));
          }
          const label=document.createElement('strong');
          const unavailable=index<0 ? (lang==='el'?'Πριν από τον πρώτο αγώνα':'Before round 1')
            : (lang==='el'?'Τέλος σεζόν':'Season over');
          label.textContent=l.year+' · '+(exists?'R'+(index+1)+' '+l.races[index]:unavailable);
          const result=document.createElement('span');
          result.textContent=exists?(l.leaders?.[index] ?? l.name)+' · '+l.points[index].toLocaleString(lang)+(lang==='el'?' β.':' pts'):'—';
          item.replaceChildren(label,result);
          readout.appendChild(item);
        });
        cursor.setAttribute('aria-valuetext',progress?v+'%':(lang==='el'?'Γύρος ':'Round ')+v);
      }
      cursor.oninput=inspect;
      svg.onpointermove=svg.onpointerdown=e=>{
        const fraction=(e.clientX-svg.getBoundingClientRect().left-left)/(right-left);
        cursor.value=String(Math.round(minX+fraction*(maxX-minX)));
        inspect();
      };
      inspect();
    };
    draw();
  };
}
