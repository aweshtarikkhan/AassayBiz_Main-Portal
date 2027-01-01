export function calculate(slug:string, inputs:string[], inclusive=false):Record<string,number>|null {
  const expected=slug==="salary-calculator"||slug==="break-even-calculator"?3:2;
  if(inputs.length!==expected)return null;
  if(inputs.some(x=>!x.trim()||!Number.isFinite(+x)||+x<0||+x>1e12))return null;
  const [a,b,c]=inputs.map(Number);
  if(slug==="salary-calculator")return c<=a+b?{"Gross pay":a+b,"Take-home pay":a+b-c}:null;
  if(slug==="break-even-calculator"){
    const contribution=Math.round(b*100)-Math.round(c*100);
    return contribution>0?{"Contribution per unit":contribution/100,"Units required":Math.ceil(Math.round(a*100)/contribution)}:null;
  }
  if(slug==="profit-margin-calculator")return a>0?{Profit:a-b,Margin:(a-b)/a*100}:null;
  if(slug==="discount-calculator")return b<=100?{Savings:a*b/100,"Final price":a*(100-b)/100}:null;
  if(slug!=="gst-calculator"||b>100)return null;
  const base=inclusive?a/(1+b/100):a;
  return {Base:base,GST:base*b/100,Total:inclusive?a:base*(1+b/100)};
}

// Use integer paise, and round each line before adding it to the document.
export function lineTotals(quantity:string,price:string,rate:string){
  if(!/^\d{1,6}(?:\.\d{1,3})?$/.test(quantity)||!+quantity||
     !/^\d{1,9}(?:\.\d{1,2})?$/.test(price)||
     !/^\d{1,3}(?:\.\d{1,2})?$/.test(rate)||+rate>100)return null;
  const units=BigInt(Math.round(+quantity*1000));
  const paise=BigInt(Math.round(+price*100));
  const base=(units*paise+500n)/1000n;
  const tax=(base*BigInt(Math.round(+rate*100))+5000n)/10000n;
  if(base+tax>99999999999999n)return null;
  return {base:Number(base),tax:Number(tax),total:Number(base+tax)};
}
