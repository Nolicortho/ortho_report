/* 小型 Excel 公式計算器：只支援台大 ceph 表用到的函數（ROUND、MROUND、DEGREES、ACOS、SQRT、ABS、IF）和四則、次方、比較。
   用法：const S=new Sheet(cells); S.set('C3',590); S.get('O3') */
(function(root){
function tok(s){const t=[];let i=0;while(i<s.length){const c=s[i];
  if(/\s/.test(c)){i++;continue}
  let m=/^\$?[A-Z]{1,2}\$?\d+/.exec(s.slice(i));if(m){t.push({k:'ref',v:m[0].replace(/\$/g,'')});i+=m[0].length;continue}
  m=/^[A-Z]+(?=\()/.exec(s.slice(i));if(m){t.push({k:'fn',v:m[0]});i+=m[0].length;continue}
  m=/^\d+(\.\d+)?([eE][-+]?\d+)?/.exec(s.slice(i));if(m){t.push({k:'num',v:+m[0]});i+=m[0].length;continue}
  m=/^(<=|>=|<>|[-+*/^(),<>=&])/.exec(s.slice(i));if(m){t.push({k:'op',v:m[0]});i+=m[0].length;continue}
  throw new Error('看不懂的公式：'+s.slice(i))}return t}
function parse(src){const t=tok(src);let p=0;const peek=()=>t[p],eat=v=>{if(!t[p]||t[p].v!==v)throw new Error('公式錯誤，缺 '+v+'：'+src);p++};
  function cmp(){let a=add();while(peek()&&['<','>','<=','>=','=','<>'].includes(peek().v)){const o=t[p++].v,b=add();a={o,a,b}}return a}
  function add(){let a=mul();while(peek()&&['+','-'].includes(peek().v)){const o=t[p++].v,b=mul();a={o,a,b}}return a}
  function mul(){let a=pow();while(peek()&&['*','/'].includes(peek().v)){const o=t[p++].v,b=pow();a={o,a,b}}return a}
  function pow(){let a=un();while(peek()&&peek().v==='^'){p++;const b=un();a={o:'^',a,b}}return a}
  function un(){if(peek()&&peek().v==='-'){p++;return {o:'neg',a:un()}}if(peek()&&peek().v==='+'){p++;return un()}return prim()}
  function prim(){const x=t[p++];if(!x)throw new Error('公式不完整：'+src);
    if(x.k==='num')return {n:x.v};if(x.k==='ref')return {r:x.v};
    if(x.k==='fn'){eat('(');const args=[];if(peek().v!==')'){args.push(cmp());while(peek().v===','){p++;args.push(cmp())}}eat(')');return {f:x.v,args}}
    if(x.v==='('){const e=cmp();eat(')');return e}throw new Error('公式錯誤：'+src)}
  const e=cmp();if(p<t.length)throw new Error('公式多出東西：'+src);return e}
const rnd=(x,d)=>{d=Math.trunc(d);const m=Math.pow(10,d);const y=Math.abs(x)*m;let r=Math.round(y+1e-9);return Math.sign(x)*r/m};   // Excel ROUND：位數取整數、0.5 往外進位
const mround=(x,m)=>{if(m===0)return 0;if(x*m<0)return NaN;const q=x/m;return Math.sign(q)*Math.round(Math.abs(q)+1e-9)*m};             // Excel MROUND
const F={ROUND:(x,d)=>rnd(x,d),MROUND:mround,DEGREES:x=>x*180/Math.PI,ACOS:x=>Math.acos(Math.max(-1,Math.min(1,x))),SQRT:Math.sqrt,ABS:Math.abs};
class Sheet{constructor(cells,opt){this.src=cells;this.ast={};this.val={};this.input={};this.exact=!!(opt&&opt.exact)}   // exact：不做 Excel 的中途四捨五入（最後再取小數一位）
  set(ref,v){this.input[ref]=v;this.val={}}
  get(ref){if(ref in this.input)return this.input[ref];if(ref in this.val)return this.val[ref];const s=this.src[ref];
    if(s===undefined||s===null||s===' ')return 0;if(typeof s==='number')return s;
    if(typeof s==='string'&&s.startsWith('=')){this.val[ref]=NaN;const a=this.ast[ref]||(this.ast[ref]=parse(s.slice(1)));const v=this.ev(a);this.val[ref]=v;return v}
    return s}
  ev(e){if('n'in e)return e.n;if('r'in e)return +this.get(e.r);
    if(e.f){if(e.f==='IF')return this.ev(e.args[0])?this.ev(e.args[1]):this.ev(e.args[2]);if(this.exact&&(e.f==='ROUND'||e.f==='MROUND'))return this.ev(e.args[0]);const fn=F[e.f];if(!fn)throw new Error('不支援的函數 '+e.f);return fn(...e.args.map(a=>this.ev(a)))}
    if(e.o==='neg')return -this.ev(e.a);const a=this.ev(e.a),b=this.ev(e.b);
    switch(e.o){case'+':return a+b;case'-':return a-b;case'*':return a*b;case'/':return a/b;case'^':return Math.pow(a,b);case'<':return a<b;case'>':return a>b;case'<=':return a<=b;case'>=':return a>=b;case'=':return a===b;case'<>':return a!==b}}}
root.CephSheet=Sheet;
})(typeof window!=='undefined'?window:global);
