import {useId} from 'react';
export default function Hourglass({progress,flowing}:{progress:number;flowing:boolean}){
 const id=useId().replace(/:/g,'');const p=Math.min(1,Math.max(0,progress));
 const upperTop=100-68*Math.sqrt(1-p);const bottomHeight=66*Math.sqrt(p);const bottomWidth=48*Math.sqrt(p);
 return <svg className="hourglass" viewBox="0 0 160 220" role="img" aria-label={`沙漏：已經過 ${Math.round(p*100)}%`}>
  <defs><clipPath id={`sand-${id}`}><path d="M29 27 H131 V39 C131 61 97 77 83 100 H77 C63 77 29 61 29 39 Z"/></clipPath><linearGradient id={`glass-${id}`} x1="0" x2="1"><stop stopColor="#FFFFFF" stopOpacity=".7"/><stop offset=".5" stopColor="#FFFFFF" stopOpacity=".1"/><stop offset="1" stopColor="#FFFFFF" stopOpacity=".6"/></linearGradient></defs>
  <path d="M26 25 H134 V38 C134 67 96 80 84 108 C96 136 134 149 134 180 V195 H26 V180 C26 149 64 136 76 108 C64 80 26 67 26 38 Z" fill={`url(#glass-${id})`} stroke="currentColor" strokeWidth="4"/>
  <rect x="20" y={upperTop} width="120" height={108-upperTop} clipPath={`url(#sand-${id})`} fill="var(--sand-color,#bda16e)"/>
  {flowing&&p<1&&<path className="sand-stream" d="M80 105 V183" fill="none" stroke="var(--sand-color,#bda16e)" strokeWidth="3" strokeDasharray="3 5"/>}
  <path d={`M${80-bottomWidth} 191 Q80 ${191-bottomHeight*1.8} ${80+bottomWidth} 191 Z`} fill="var(--sand-color,#bda16e)"/>
  <path d="M39 38 C39 57 60 66 68 76 M39 179 V187" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".7"/>
  <rect x="16" y="15" width="128" height="13" rx="5" fill="currentColor"/><rect x="16" y="193" width="128" height="13" rx="5" fill="currentColor"/>
 </svg>;
}
