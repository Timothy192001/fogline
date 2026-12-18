// Times in seconds, sampled directly so a slow frame cannot accumulate pose drift.
export const RESCUE = 2.1
export const RELEASE = 6.5
export function ease(t:number) {
  const x=Math.max(0,Math.min(1,t))
  return x*x*(3-2*x)
}

/** Wind up, snap at contact, then drag the shoulder back before letting go. */
export function biteCycle(t:number) {
  const grounded=t>=RESCUE
  const phase=grounded ? (t-RESCUE+.29) % .94 : t
  const clamp=grounded ? ease((phase-.17)/.11)*(1-ease((phase-.57)/.22)) : ease((t-1.97)/.13)
  const pull=grounded ? ease((phase-.3)/.25)*(1-ease((phase-.55)/.39)) : 0
  const dive=grounded ? ease(phase/.2)*(1-ease((phase-.32)/.24)) : ease((t-1.64)/.39)
  const jaw=grounded ? .1+.9*(1-clamp) : (.62+.38*ease((t-1.48)/.32))*(1-.92*clamp)
  return {jaw,pull,dive,clamp}
}

/** A short buckle, longer recovery, and a catch-up step. */
export function stumble(time:number,seed:number) {
  const t=(time+seed*4.9)%(3.2+seed*2.2)
  return ease(t/.21)*(1-ease((t-.21)/.46))
}
