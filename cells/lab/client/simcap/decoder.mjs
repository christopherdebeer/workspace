// Equal chord priors; the saved constants omit the Gaussian normalizer shared by all chords.
export function decode(readings,mode,weights){
  const [a,b]=readings;
  const diff=a.map((v,i)=>v-b[i]);
  const x=mode==='A'?a:mode==='diff'?diff:[...a,...diff];
  const scores=weights[mode].map(components=>{
    const terms=components.map(g=>{
      const d=x.map((v,i)=>v-g.mean[i]);
      const q=d.reduce((s,v,i)=>s+v*g.precision[i].reduce((u,w,j)=>u+w*d[j],0),0);
      return g.logWeight-q/2;
    });
    const peak=Math.max(...terms);
    return peak+Math.log(terms.reduce((s,v)=>s+Math.exp(v-peak),0));
  });
  return scores.indexOf(Math.max(...scores));
}
