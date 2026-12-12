import { useEffect, useMemo, useState } from 'react';
import { ShoppingBasket, Phone, Leaf, Trash2, UserPlus } from 'lucide-react';
import { supabase, supabaseReady } from './supabase';

function formatRiyals(value) { return Math.round(Number(value)||0).toLocaleString('ar-SA',{maximumFractionDigits:0}); }

function isAllowedPurchaseAmount(value) {
  const amount=String(value??'').trim();
  return /^\d+$/.test(amount);
}

function isAllowedQuarterAmount(value) {
  const amount=String(value??'').trim();
  return /^\d+$/.test(amount);
}

const purchaseAmountError='قيمة الشراء تقبل الريال الصحيح فقط دون كسور.';

function allocatedSpend(product,value){
  const amount=Number(value)||0;
  if(product.sale_type==='piece'){
    const price=Number(product.price)||0;
    return price>0?Math.floor((amount+1e-9)/price)*price:0;
  }
  return amount;
}

function readSavedCart() {
  try {
    const saved=JSON.parse(localStorage.getItem('ahmari_cart_v1')||'{}');
    return {
      pieces:saved&&typeof saved.pieces==='object'&&saved.pieces&&!Array.isArray(saved.pieces)?saved.pieces:{},
      amounts:saved&&typeof saved.amounts==='object'&&saved.amounts&&!Array.isArray(saved.amounts)?saved.amounts:{},
      weights:saved&&typeof saved.weights==='object'&&saved.weights&&!Array.isArray(saved.weights)?saved.weights:{}
    };
  } catch { return {pieces:{},amounts:{},weights:{}}; }
}

function readCustomer() {
  try { const saved=localStorage.getItem('ahmari_customer'); return saved?JSON.parse(saved):null; }
  catch { return null; }
}

export default function App() {
  const [products,setProducts]=useState([]);
  const [staff,setStaff]=useState([]);
  const [pieces,setPieces]=useState(()=>readSavedCart().pieces);
  const [amounts,setAmounts]=useState(()=>readSavedCart().amounts);
  const [weights,setWeights]=useState(()=>readSavedCart().weights);
  const [amountTouched,setAmountTouched]=useState({});
  const [balance,setBalance]=useState(null);
  const [redeemAmount,setRedeemAmount]=useState('0');
  const [customer,setCustomer]=useState(readCustomer);
  const [name,setName]=useState(()=>readCustomer()?.name||'');
  const [phone,setPhone]=useState(()=>readCustomer()?.phone||'');
  const [notice,setNotice]=useState('');
  const [cartToast,setCartToast]=useState(null);
  const [loading,setLoading]=useState(true);
  const [productSearch,setProductSearch]=useState('');
  const [complaintOpen,setComplaintOpen]=useState(false);
  const [inviteOpen,setInviteOpen]=useState(false);
  const [referralInfo,setReferralInfo]=useState(null);
  const [referralLoading,setReferralLoading]=useState(false);
  const [referralMessage,setReferralMessage]=useState('');
  const [pendingReferralCode,setPendingReferralCode]=useState('');
  const [complaintText,setComplaintText]=useState('');
  const [complaintNotice,setComplaintNotice]=useState('');
  const [budgetOpen,setBudgetOpen]=useState(false);
  const [budgetStep,setBudgetStep]=useState(1);
  const [customBudget,setCustomBudget]=useState('');
  const [customAllocations,setCustomAllocations]=useState({});
  const [budgetNotice,setBudgetNotice]=useState('');
  const [budgetProductSearch,setBudgetProductSearch]=useState('');
  const [floatingGuideOpen,setFloatingGuideOpen]=useState(false);

  useEffect(()=>{
    try {
      if(localStorage.getItem('ahmari_floating_guide_seen')!=='yes') setFloatingGuideOpen(true);
    } catch { setFloatingGuideOpen(true); }
  },[]);

  function closeFloatingGuide(){
    setFloatingGuideOpen(false);
    try { localStorage.setItem('ahmari_floating_guide_seen','yes'); } catch {}
  }

  useEffect(()=>{
    try {
      const fromLink=new URLSearchParams(window.location.search).get('ref');
      const saved=fromLink||localStorage.getItem('ahmari_pending_referral')||'';
      if(/^[A-Z0-9]{6,16}$/i.test(saved)){
        const normalized=saved.toUpperCase();
        localStorage.setItem('ahmari_pending_referral',normalized);
        setPendingReferralCode(normalized);
      }
    } catch {}
  },[]);

  useEffect(()=>{
    try {
      localStorage.setItem('ahmari_cart_v1',JSON.stringify({pieces,amounts,weights}));
    } catch {}
  },[pieces,amounts,weights]);

  useEffect(()=>{
    let live=true;
    if(!supabaseReady){
      setNotice('تعذر الاتصال بالخدمة حالياً. حاول مرة أخرى لاحقاً.');
      setLoading(false);
      return;
    }

    // Load products independently: a slow staff lookup must never hide the catalog.
    let productTimer;
    (async()=>{
      try {
        const request=supabase.from('products').select('id,name,category,price,image_url,sale_type').eq('active',true).eq('store_available',true).order('name');
        const timeout=new Promise((_,reject)=>{
          productTimer=setTimeout(()=>reject(new Error('تأخر تحميل المنتجات. تحقق من الإنترنت ثم أعد المحاولة.')),20000);
        });
        const result=await Promise.race([request,timeout]);
        if(!live)return;
        if(result.error)setNotice('تعذر تحميل المنتجات: '+result.error.message);
        else setProducts(result.data||[]);
      } catch(error) {
        if(live)setNotice(error?.message||'تعذر تحميل المنتجات. حاول تحديث الصفحة.');
      } finally {
        clearTimeout(productTimer);
        if(live)setLoading(false);
      }
    })();

    // Staff data is optional for displaying products and has its own short timeout.
    let staffTimer;
    (async()=>{
      try {
        const request=supabase.from('staff').select('id,name,phone,shift_key,start_time,end_time').eq('active',true);
        const timeout=new Promise((_,reject)=>{
          staffTimer=setTimeout(()=>reject(new Error('تأخر تحميل بيانات الموظف')),8000);
        });
        const result=await Promise.race([request,timeout]);
        if(live&&!result.error)setStaff(result.data||[]);
      } catch {
        if(live)setStaff([]);
      } finally {
        clearTimeout(staffTimer);
      }
    })();

    return()=>{live=false;clearTimeout(productTimer);clearTimeout(staffTimer);};
  },[]);

  useEffect(()=>{
    if(!supabaseReady)return;
    const timer=window.setInterval(async()=>{
      const {data,error}=await supabase.from('products').select('id,name,category,price,image_url,sale_type').eq('active',true).eq('store_available',true).order('name');
      if(!error)setProducts(data||[]);
    },5000);
    return()=>window.clearInterval(timer);
  },[]);

  const walletPhone=customer?.phone||phone;
  useEffect(()=>{
    if(!/^05\d{8}$/.test(walletPhone)||!supabaseReady){setBalance(0);return;}
    let live=true, timer;
    setBalance(null);
    const request=supabase.rpc('get_customer_balance',{p_phone:walletPhone});
    const timeout=new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error('تأخر تحميل رصيدك. حاول إعادة المحاولة.')),12000);
    });
    Promise.race([request,timeout]).then(({data,error})=>{
      if(!live)return;
      if(error){setBalance(null);setNotice('تعذر تحميل رصيدك حالياً: '+error.message);}
      else setBalance(Number(data)||0);
    }).catch(error=>{
      if(live){setBalance(null);setNotice(error?.message||'تعذر تحميل رصيدك حالياً.');}
    }).finally(()=>clearTimeout(timer));
    return()=>{live=false;clearTimeout(timer);};
  },[walletPhone]);

  const customBudgetSpent=useMemo(()=>products.reduce((sum,p)=>sum+allocatedSpend(p,customAllocations[p.id]),0),[products,customAllocations]);
  const customBudgetRemaining=(Number(customBudget)||0)-customBudgetSpent;

  const total=useMemo(()=>products.reduce((sum,p)=>{
    const price=Number(p.price)||0;
    return sum+(p.sale_type==='piece'?(Number(pieces[p.id])||0)*price:((Number(weights[p.id])||0)>0?(Number(weights[p.id])||0)*price:(Number(amounts[p.id])||0)));
  },0),[products,pieces,amounts,weights]);

  useEffect(()=>{
    if(balance===null)return;
    setRedeemAmount(current=>{
      if(String(current??'').trim()==='')return current;
      const maximum=Math.max(0,Math.floor(Math.min(Number(balance)||0,Number(total)||0)));
      return String(Math.min(Number(current)||0,maximum));
    });
  },[balance,total]);

  const employee=(()=>{
    const m=new Date().getHours()*60+new Date().getMinutes();
    return staff.find(s=>{
      const [h,mi]=s.start_time.split(':').map(Number),[eh,em]=s.end_time.split(':').map(Number);
      const start=h*60+mi, end=eh*60+em;
      // Support shifts that continue past midnight (for example 20:00–08:00).
      return start<=end ? m>=start&&m<end : m>=start||m<end;
    })||staff[0];
  })();

  function addProductToCart(p){
    if(p.sale_type==='piece'){
      const next=Math.min(999,(Number(pieces[p.id])||0)+1);
      setPieces(q=>({...q,[p.id]:next}));
      setCartToast({name:p.name,quantity:next,unit:next===1?'حبة':'حبات'});
    }else{
      const next=Math.min(999,(Number(weights[p.id])||0)+1);
      setWeights(q=>({...q,[p.id]:next}));
      setAmounts(q=>({...q,[p.id]:''}));
      setCartToast({name:p.name,quantity:next,unit:'كيلو'});
    }
  }

  useEffect(()=>{
    if(!cartToast)return;
    const timer=setTimeout(()=>setCartToast(null),2400);
    return()=>clearTimeout(timer);
  },[cartToast]);


  function openBudgetBuilder(){
    setCustomBudget('');
    setCustomAllocations({});
    setBudgetNotice('');
    setBudgetProductSearch('');
    setBudgetStep(1);
    setBudgetOpen(true);
  }

  function continueBudgetBuilder(){
    if(!isAllowedQuarterAmount(customBudget)||!(Number(customBudget)>0)){
      setBudgetNotice('أدخل الميزانية بالريال الصحيح فقط دون كسور.');
      return;
    }
    setBudgetNotice('');
    setBudgetStep(2);
  }

  function updateBudgetAllocation(product,value){
    const clean=String(value??'').replace(/[^0-9]/g,'');
    const otherSpent=products.reduce((sum,item)=>item.id===product.id?sum:sum+allocatedSpend(item,customAllocations[item.id]),0);
    const available=Math.max(0,(Number(customBudget)||0)-otherSpent);
    if(clean.trim()!==''&&Number(clean)>available+0.000001){
      setBudgetNotice('المبلغ أكبر من المتبقي المتاح. المتاح لهذا المنتج '+formatRiyals(available)+' ريال.');
      return;
    }
    setCustomAllocations(current=>({...current,[product.id]:clean}));
    setBudgetNotice('');
  }

  function applyCustomBasket(){
    const selected=products.filter(p=>Number(customAllocations[p.id])>0);
    if(!selected.length){setBudgetNotice('اختر منتجاً واحداً على الأقل وحدد المبلغ المخصص له.');return;}
    const invalid=selected.filter(p=>{
      const amount=Number(customAllocations[p.id])||0;
      if(p.sale_type==='piece')return !isAllowedQuarterAmount(customAllocations[p.id])||!(Number(p.price)>0)||Math.floor((amount+1e-9)/Number(p.price))<1;
      return !isAllowedQuarterAmount(customAllocations[p.id])||!(Number(p.price)>0)||(amount/Number(p.price)*1000)<200;
    });
    if(invalid.length){
      setBudgetNotice(invalid.map(p=>p.sale_type==='piece'?'تحقق من مبلغ '+p.name+'؛ يجب أن يكون بالريال الصحيح، وأن يكفي لشراء حبة واحدة على الأقل.':'تحقق من مبلغ '+p.name+'؛ يجب أن يكون بالريال الصحيح وبكمية لا تقل عن 200 جرام.').join(' '));
      return;
    }
    if(customBudgetRemaining< -0.000001){setBudgetNotice('تجاوزت الميزانية المحددة. خفّض المبالغ حتى يصبح المتبقي صفراً أو أكثر.');return;}
    const nextPieces={...pieces},nextWeights={...weights},nextAmounts={...amounts};
    selected.forEach(p=>{
      const amount=Number(customAllocations[p.id])||0;
      const price=Number(p.price)||0;
      if(p.sale_type==='piece'){
        const count=Math.floor((amount+1e-9)/price);
        nextPieces[p.id]=(Number(nextPieces[p.id])||0)+count;
      }else{
        const currentKg=(Number(nextWeights[p.id])||0)>0?Number(nextWeights[p.id]):(Number(nextAmounts[p.id])||0)/price;
        nextWeights[p.id]=currentKg+amount/price;
        nextAmounts[p.id]='';
      }
    });
    setPieces(nextPieces);setWeights(nextWeights);setAmounts(nextAmounts);
    setBudgetOpen(false);setBudgetNotice('');
  }

  async function openInvite(){
    setInviteOpen(true);
    setReferralMessage('');
    setReferralInfo(null);
    const activePhone=customer?.phone||phone;
    if(!/^05\d{8}$/.test(activePhone)){
      setReferralMessage('أدخل رقم جوالك في بيانات الطلب أولاً حتى نعرض رمز دعوتك الخاص.');
      return;
    }
    setReferralLoading(true);
    const [{data,error},{data:currentBalance,error:balanceError}]=await Promise.all([
      supabase.rpc('get_customer_referral_info',{p_phone:activePhone}),
      supabase.rpc('get_customer_balance',{p_phone:activePhone})
    ]);
    setReferralLoading(false);
    if(error){setReferralMessage('تعذر تحميل رمز الدعوة: '+error.message);return;}
    const info=Array.isArray(data)?data[0]:data;
    if(!info?.referral_code){setReferralMessage('تعذر إنشاء رمز الدعوة حالياً. حاول مرة أخرى.');return;}
    setReferralInfo(info);
    if(!balanceError)setBalance(Number(currentBalance)||0);
  }

  function shareReferral(){
    if(!referralInfo?.referral_code)return;
    const inviteUrl=new URL('https://baqala-alahmari-react.pages.dev/');
    inviteUrl.searchParams.set('ref',referralInfo.referral_code);
    const message='يسعدني دعوتك إلى متجر تموينات الأحمري للخضار والفواكه الطازجة. افتح الرابط واطلب بسهولة: '+inviteUrl.toString()+'\n\nوعندما يصل إجمالي مشترياتك المؤكدة والمستلمة إلى 15 ريالاً، أحصل أنا على مكافأة دعوة بقيمة 3 ريالات.';
    window.open('https://wa.me/?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');
  }

  function sendComplaint(){
    const message=complaintText.trim();
    if(!message){setComplaintNotice('اكتب تفاصيل الشكوى أولاً.');return;}
    if(!employee?.phone){setComplaintNotice('لا يوجد رقم واتساب للموظف حالياً، يرجى المحاولة لاحقاً.');return;}
    const customerName=customer?.name||name.trim()||'عميل المتجر';
    const customerPhone=customer?.phone||phone||'غير مسجل';
    const text=`السلام عليكم ورحمة الله وبركاته،

أنا العميل: ${customerName}
رقم جوالي: ${customerPhone}

أود تقديم الشكوى التالية:
${message}

أرجو منكم مراجعة الشكوى ومعالجة الملاحظة.

وشكراً لكم.`;
    window.open('https://wa.me/'+employee.phone+'?text='+encodeURIComponent(text),'_blank');
    setComplaintOpen(false);setComplaintText('');setComplaintNotice('');
  }

  async function order(){
    if(!customer&&!name.trim())return setNotice('اكتب اسمك أولاً');
    if(!customer&&!/^05\d{8}$/.test(phone))return setNotice('أدخل رقم جوال سعودي صحيح يبدأ بـ 05');
    const invalidAmounts=products.filter(p=>p.sale_type!=='piece'&&!(Number(weights[p.id])>0)&&String(amounts[p.id]??'').trim()!==''&&!isAllowedPurchaseAmount(amounts[p.id]));
    if(invalidAmounts.length){setAmountTouched(q=>({...q,...Object.fromEntries(invalidAmounts.map(p=>[p.id,true]))}));return setNotice(purchaseAmountError+' صحح المبلغ في: '+invalidAmounts.map(p=>p.name).join('، '));}
    const chosen=products.filter(p=>p.sale_type==='piece'?(Number(pieces[p.id])||0)>0:((Number(weights[p.id])||0)>0||(Number(amounts[p.id])||0)>0));
    if(!chosen.length)return setNotice('اختر المنتجات وحدد العدد أو المبلغ');
    const underMinimum=chosen.filter(p=>p.sale_type!=='piece'&&!(Number(weights[p.id])>0)&&Number(p.price)>0&&((Number(amounts[p.id])||0)/Number(p.price)*1000)<200);
    if(underMinimum.length){setAmountTouched(q=>({...q,...Object.fromEntries(underMinimum.map(p=>[p.id,true]))}));return setNotice('الحد الأدنى للشراء 200 جرام لكل صنف يُباع بالكيلو. عدّل المبلغ في: '+underMinimum.map(p=>p.name).join('، '));}
    if(!supabaseReady)return setNotice('تعذر الاتصال بالخدمة حالياً');
    const customerName=customer?.name||name.trim(), customerPhone=customer?.phone||phone;
    const orderTotal=chosen.reduce((sum,p)=>sum+(p.sale_type==='piece'?(Number(pieces[p.id])||0)*Number(p.price):((Number(weights[p.id])||0)>0?(Number(weights[p.id])||0)*Number(p.price):(Number(amounts[p.id])||0))),0);
    if(String(redeemAmount??'').trim()!==''&&!isAllowedQuarterAmount(redeemAmount))return setNotice('مبلغ الرصيد يقبل الريال الصحيح فقط دون كسور.');
    if(balance===null&&Number(redeemAmount)>0)return setNotice('انتظر حتى يكتمل تحميل رصيدك ثم أعد المحاولة');
    const requestedRedeem=Math.min(orderTotal,Math.max(0,Number(redeemAmount)||0));
    if(requestedRedeem>balance)return setNotice('الرصيد المطلوب أكبر من رصيدك المتاح');
    const pendingCode=localStorage.getItem('ahmari_pending_referral');
    const rows=chosen.map(p=>{
      const price=Number(p.price)||0;
      const quantity=p.sale_type==='piece'?(Number(pieces[p.id])||0):((Number(weights[p.id])||0)>0?(Number(weights[p.id])||0):(Number(amounts[p.id])||0)/(price||1));
      const lineTotal=quantity*price;
      return {product_id:String(p.id).startsWith('local-')?null:p.id,product_name:p.name,quantity,unit_price:price,line_total:lineTotal};
    });
    const {data:submitted,error:e}=await supabase.rpc('submit_store_order',{
      p_order:{
        customer_name:customerName,customer_phone:customerPhone,staff_id:employee?.id||null,
        shift_key:employee?.shift_key||'morning',staff_name:employee?.name||null,
        total:orderTotal,redeemed_balance:requestedRedeem,referral_code:pendingCode||null
      },
      p_items:rows
    });
    if(e)return setNotice('فشل حفظ الطلب: '+e.message);
    const o=Array.isArray(submitted)?submitted[0]:submitted;
    if(!o?.id||!o?.created_at)return setNotice('تم إرسال الطلب لكن لم تصل بيانات تأكيده. يرجى التواصل مع المتجر قبل إعادة الإرسال.');
    if(pendingCode){localStorage.removeItem('ahmari_pending_referral');setPendingReferralCode('');}
    const saved={name:customerName,phone:customerPhone};
    localStorage.setItem('ahmari_customer',JSON.stringify(saved));setCustomer(saved);
    if(employee?.phone){
      const lines=chosen.map(p=>{
        const price=Number(p.price)||0;
        if(p.sale_type==='piece'){
          const qty=Number(pieces[p.id])||0;
          return '• '+p.name+' | العدد: '+qty+' حبة | سعر الحبة: '+formatRiyals(price)+' ريال | الإجمالي: '+formatRiyals(qty*price)+' ريال';
        }
        const amount=(Number(weights[p.id])||0)>0?(Number(weights[p.id])||0)*price:(Number(amounts[p.id])||0);
        const weight=(Number(weights[p.id])||0)>0?(Number(weights[p.id])||0)*1000:(price>0?Math.round(amount/price*1000):0);
        return '• '+p.name+' | الوزن: '+weight+' جرام | سعر الكيلو: '+formatRiyals(price)+' ريال | السعر: '+formatRiyals(amount)+' ريال';
      });
      const netTotal=Math.max(0,orderTotal-requestedRedeem);
      const orderDate=new Date(o.created_at);
      const dateText=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',day:'2-digit',month:'2-digit',year:'numeric'}).format(orderDate);
      const timeText=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(orderDate);
      window.open('https://wa.me/'+employee.phone+'?text='+encodeURIComponent('السلام عليكم ورحمة الله وبركاته\n\n🛒 طلب جديد\nالعميل: '+customerName+'\nالجوال: '+customerPhone+'\nتاريخ الطلب: '+dateText+'\nوقت الطلب: '+timeText+' (بتوقيت السعودية)\n\nالأصناف:\n'+lines.join('\n')+'\n\nالإجمالي بعد الخصم: '+formatRiyals(netTotal)+' ريال\n\nيرجى تجهيز الأصناف حسب الكميات والأوزان الموضحة.'),'_blank');
    }
    setNotice('تم حفظ الطلب بنجاح'+(employee?' وإرساله للموظف':'')+'. يُخصم الرصيد وتُضاف المكافأة بعد تأكيد استلام الطلب.');setPieces({});setAmounts({});setWeights({});setRedeemAmount('0');
  }

  return <div className="page" dir="rtl">
    {cartToast&&<div className="cart-toast" role="status" aria-live="polite">
      <span className="cart-toast-title">تم تحديث سلة مشترياتك</span>
      <span className="cart-toast-message">{cartToast.name} · {cartToast.quantity} {cartToast.unit}</span>
    </div>}
    <header><div className="brand"><Leaf/> خضار تموينات الأحمري</div><p>حي المنار · طازج يومياً</p></header>
    <div className="store-banner"><img src="https://i.postimg.cc/MGQDy5r7/IMG-20261212-WA2733.jpg" alt="بانر تموينات الأحمري" /></div>
    <main>
      <h1><ShoppingBasket/> اطلب من الأحمري</h1>
      <p>اختر العدد للأصناف التي تباع بالحبة، أو حدد المبلغ الذي ترغب به للأصناف التي تباع بالوزن. الأسعار.</p>
      {loading&&<p>جارٍ تحميل المنتجات…</p>}
      <input className="product-search" type="search" value={productSearch} onChange={e=>setProductSearch(e.target.value)} placeholder="ابحث عن اسم المنتج…" aria-label="البحث باسم المنتج" />
      <button type="button" className="floating-budget" onClick={openBudgetBuilder} aria-label="شكّل سلتك بميزانيتك"><span className="budget-icon">✦</span><span>شكّل سلتك</span></button>
      <button type="button" className="floating-complaint" onClick={()=>{setComplaintNotice('');setComplaintOpen(true);}} aria-label="إرسال شكوى"><span className="complaint-icon">!</span><span>شكوى</span></button>
      <button type="button" className="floating-invite" onClick={openInvite} aria-label="دعوة صديق"><UserPlus size={22}/><span>دعوة صديق</span></button>
      <button type="button" className="floating-cart" onClick={()=>document.getElementById('shopping-cart')?.scrollIntoView({behavior:'smooth',block:'start'})} aria-label="الانتقال إلى سلة المشتريات"><ShoppingBasket size={25}/><span className="cart-count">{products.filter(p=>Object.prototype.hasOwnProperty.call(p.sale_type==='piece'?pieces:amounts,p.id)).length}</span></button>
      {(()=>{const q=productSearch.trim().toLocaleLowerCase('ar');const filtered=products.filter(p=>p.name.toLocaleLowerCase('ar').includes(q));return <>{['dates','leafy','veg','fruit'].map(cat=>{const items=filtered.filter(p=>p.category===cat);return items.length?<section key={cat} className={`category-section category-${cat}`}>
        <h2>{{dates:'التمور',leafy:'الورقيات',veg:'الخضار',fruit:'الفواكه'}[cat]}</h2>
        <div className="grid">{items.map(p=><article key={p.id} role="button" tabIndex={0} aria-label={`إضافة ${p.name} إلى السلة`} onClick={e=>{if(e.target.closest("button,input"))return;addProductToCart(p);}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();addProductToCart(p);}}}>
          <div className="pic">{p.image_url?<img src={p.image_url} alt={p.name}/>:<span>{{dates:'🌴',leafy:'🥬',veg:'🥕',fruit:'🍎'}[p.category]||'🥬'}</span>}</div>
          <b>{p.name}</b>
          <span>السعر: {formatRiyals(p.price)} ريال {p.sale_type==='piece'?'للحبة':'للكيلو'}</span>

        </article>)}</div>
      </section>:null;})}{!filtered.length&&<p className="notice">لا توجد منتجات بهذا الاسم.</p>}</>;})()}
      <section className="shopping-cart" id="shopping-cart">
        <h2><ShoppingBasket size={21}/> سلة مشترياتك</h2>
        {(()=>{const chosen=products.filter(p=>Object.prototype.hasOwnProperty.call(p.sale_type==='piece'?pieces:amounts,p.id));return chosen.length?<div className="cart-lines">{chosen.map(p=>{const price=Number(p.price)||0;const piece=p.sale_type==='piece';const kg=Number(weights[p.id])||0;const qty=piece?(Number(pieces[p.id])||0):(kg>0?kg:(Number(amounts[p.id])||0)/(price||1));const line=piece?qty*price:(kg>0?kg*price:Number(amounts[p.id]));return <div className="cart-line" key={p.id}><div className="cart-line-info"><b>{p.name}</b><span>{piece?'سعر الحبة: '+formatRiyals(price)+' ريال': 'سعر الكيلو: '+formatRiyals(price)+' ريال'}</span><div className="cart-edit">{piece?<><label>العدد</label><div className="cart-qty"><button type="button" onClick={()=>setPieces(q=>({...q,[p.id]:Math.max(0,(Number(q[p.id])||0)-1)}))}>−</button><strong>{qty}</strong><button type="button" onClick={()=>setPieces(q=>({...q,[p.id]:Math.min(999,(Number(q[p.id])||0)+1)}))}>+</button></div></>:<><label>الكمية بالكيلو</label><div className="cart-qty"><button type="button" onClick={()=>{setWeights(q=>({...q,[p.id]:Math.max(0,(Number(q[p.id])||0)-1)}));setAmounts(q=>({...q,[p.id]:''}));}}>−</button><strong>{kg>0?kg+' كيلو':'—'}</strong><button type="button" onClick={()=>{setWeights(q=>({...q,[p.id]:Math.min(999,(Number(q[p.id])||0)+1)}));setAmounts(q=>({...q,[p.id]:''}));}}>+</button></div><label>أو قيمة الشراء (ريال)</label><div className="cart-weight-edit"><input className="cart-amount-input" type="text" inputMode="numeric" aria-invalid={!!amountTouched[p.id]&&String(amounts[p.id]??'').trim()!==''&&!isAllowedPurchaseAmount(amounts[p.id])} value={amounts[p.id]??''} onChange={e=>{const value=e.target.value.replace(/[^0-9]/g,'');setAmounts(q=>({...q,[p.id]:value}));setWeights(q=>({...q,[p.id]:0}));setAmountTouched(q=>({...q,[p.id]:false}));}} onBlur={()=>setAmountTouched(q=>({...q,[p.id]:true}))}/><small className={`grams-hint ${amountTouched[p.id]&&String(amounts[p.id]??'').trim()!==''&&!isAllowedPurchaseAmount(amounts[p.id])?'grams-error':amountTouched[p.id]&&String(amounts[p.id]??'').trim()!==''&&Number(amounts[p.id])>0&&price>0&&(line/price*1000)<200?'grams-error':''}`}>{amountTouched[p.id]&&String(amounts[p.id]??'').trim()!==''&&!isAllowedPurchaseAmount(amounts[p.id])?purchaseAmountError:amountTouched[p.id]&&String(amounts[p.id]??'').trim()!==''&&Number(amounts[p.id])>0&&price>0&&(line/price*1000)<200?'أقل من الحد الأدنى (200 جرام)':String(amounts[p.id]??'').trim()!==''&&Number(amounts[p.id])>0&&price>0?'≈ '+(line/price*1000).toLocaleString('ar-SA',{maximumFractionDigits:0})+' جرام':' '}</small></div></>}</div><strong>الإجمالي: {formatRiyals(line)} ريال</strong></div><button type="button" className="cart-remove" onClick={()=>{if(piece){setPieces(q=>{const next={...q};delete next[p.id];return next;});}else{setAmounts(q=>{const next={...q};delete next[p.id];return next;});setWeights(q=>{const next={...q};delete next[p.id];return next;});}}}><Trash2 size={16}/> إزالة</button></div>})}</div>:<p className="empty-cart">سلتك فارغة. اختر المنتجات وأضف الكمية أو المبلغ.</p>})()}
        <div className="cart-grand-total"><span>إجمالي المشتريات</span><strong>{formatRiyals(total)} ريال</strong></div>
      </section>
      <section className="customer">
        <h2>بيانات الطلب</h2>
        {customer?<div className="saved-customer"><b>مرحباً {customer.name}</b><span>رقم الجوال: {customer.phone}</span><small>تم حفظ بياناتك، لن نطلبها منك مرة أخرى على هذا الجهاز.</small></div>:<>
          <input value={name} onChange={e=>setName(e.target.value)} placeholder="اسم العميل"/>
          <input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="رقم الجوال 05xxxxxxxx" maxLength="10" inputMode="tel"/>
        </>}
        {(customer||/^05\d{8}$/.test(phone))&&<div className="wallet"><b>رصيد مشترياتك: {balance===null?'جار تحميل الرصيد…':formatRiyals(balance)} ريال</b><label htmlFor="redeemBalance">استخدم من رصيدك في هذا الطلب</label><input id="redeemBalance" type="text" inputMode="numeric" aria-invalid={String(redeemAmount??'').trim()!==''&&!isAllowedQuarterAmount(redeemAmount)} value={redeemAmount} onChange={e=>{const value=e.target.value.replace(/[^0-9]/g,'');const amount=value===''?'':String(Math.min(Number(value)||0,balance===null?Number.MAX_SAFE_INTEGER:Math.max(0,Math.floor(Math.min(Number(balance)||0,Number(total)||0)))));setRedeemAmount(amount);}} /><small className={String(redeemAmount??'').trim()!==''&&!isAllowedQuarterAmount(redeemAmount)?'grams-error':''}>{String(redeemAmount??'').trim()!==''&&!isAllowedQuarterAmount(redeemAmount)?'المبلغ المسموح ريال صحيح فقط دون كسور.':''}</small></div>}
        <div className="total">الإجمالي: {formatRiyals(total)} ريال</div>
        {(customer||/^05\d{8}$/.test(phone))&&Number(redeemAmount)>0&&<div className="total">المتبقي بعد الرصيد: {formatRiyals(Math.max(0,total-Math.min(total,Number(redeemAmount)||0)))} ريال</div>}
        <small>تُضاف مكافأة 5% بعد تأكيد استلام الطلب من المحل.</small>
        <button className="send" onClick={order}><Phone/> حفظ الطلب وإرساله</button>
      </section>
      {notice&&<div className="notice">{notice}</div>}
    </main>
    
    {budgetOpen&&<div className="budget-overlay" role="dialog" aria-modal="true" aria-labelledby="budget-title">
      <div className="budget-modal">
        <button type="button" className="budget-close" onClick={()=>setBudgetOpen(false)} aria-label="إغلاق">×</button>
        <div className="budget-symbol">🧺</div>
        <p className="budget-kicker">تسوّق على قد ميزانيتك</p>
        <h2 id="budget-title">شكّل سلتك بمبلغك</h2>
        {budgetStep===1?<>
          <p className="budget-intro">أدخل المبلغ الذي تريد التسوق به، وبعدها اختر المنتجات وحدد نصيب كل منتج من الميزانية.</p>
          <label className="budget-label" htmlFor="custom-budget-value">ميزانيتك بالريال</label>
          <div className="budget-entry"><input id="custom-budget-value" type="text" inputMode="numeric" value={customBudget} onChange={e=>{setCustomBudget(e.target.value.replace(/[^0-9]/g,''));setBudgetNotice('');}} placeholder="مثلاً 50"/><span>ريال</span></div>
          {budgetNotice&&<p className="budget-error" role="alert">{budgetNotice}</p>}
          <button type="button" className="budget-primary" onClick={continueBudgetBuilder}>التالي: اختيار المنتجات</button>
        </>:<>
          <div className="budget-summary"><span>ميزانيتك</span><strong>{formatRiyals(customBudget)} ريال</strong></div>
          <p className="budget-intro">اختر المنتجات، ثم اكتب المبلغ الذي تخصصه لكل منتج. المتبقي يتحدث تلقائياً.</p>
          <input className="budget-search" type="search" value={budgetProductSearch} onChange={e=>setBudgetProductSearch(e.target.value)} placeholder="ابحث عن منتج…" aria-label="البحث عن منتج في تشكيل السلة" />
          <div className="budget-products">{products.filter(p=>p.name.toLocaleLowerCase('ar').includes(budgetProductSearch.trim().toLocaleLowerCase('ar'))).map(p=>{
            const amount=String(customAllocations[p.id]??'');
            const price=Number(p.price)||0;
            const quantity=p.sale_type==='piece'?(price>0?Math.floor((Number(amount)||0)/price):0):(price>0?(Number(amount)||0)/price:0);
            const invalid=amount.trim()!==''&&Number(amount)>0&&(p.sale_type==='piece'?quantity<1:(!isAllowedQuarterAmount(amount)||(quantity*1000)<200));
            return <div className="budget-product" key={p.id}>
              <div className="budget-product-info"><b>{p.name}</b><small>{formatRiyals(price)} ريال {p.sale_type==='piece'?'للحبة':'للكيلو'}</small></div>
              <div className="budget-product-input"><input type="text" inputMode="numeric" value={amount} onChange={e=>updateBudgetAllocation(p,e.target.value)} placeholder="0" aria-label={'المبلغ المخصص لـ '+p.name}/><span>ريال</span></div>
              {Number(amount)>0&&<small className={invalid?'budget-product-hint invalid':'budget-product-hint'}>{invalid?(p.sale_type==='piece'?'المبلغ لا يكفي لحبة واحدة':'الحد الأدنى 200 جرام والمبلغ بالريال الصحيح'):p.sale_type==='piece'?quantity+' حبة':'≈ '+Math.round(quantity*1000).toLocaleString('ar-SA')+' جرام'}</small>}
            </div>;
          })}{!products.length&&<p className="budget-empty">جارٍ تحميل المنتجات…</p>}</div>
          <div className="budget-totals"><div><span>المبلغ الموزع</span><b>{formatRiyals(customBudgetSpent)} ريال</b></div><div className="budget-remaining"><span>المتبقي من الميزانية</span><strong>{formatRiyals(customBudgetRemaining)} ريال</strong></div></div>
          {budgetNotice&&<p className="budget-error" role="alert">{budgetNotice}</p>}
          <button type="button" className="budget-primary" onClick={applyCustomBasket}>إضافة التشكيلة إلى سلة مشترياتك</button>
          <button type="button" className="budget-secondary" onClick={()=>{setBudgetStep(1);setBudgetNotice('');}}>تعديل الميزانية</button>
        </>}
        <small className="budget-footnote">الأصناف المباعة بالوزن تخضع لحد أدنى 200 جرام، والكميات تُحسب حسب أسعار المتجر.</small>
      </div>
    </div>}
    {inviteOpen&&<div className="invite-overlay" role="dialog" aria-modal="true" aria-labelledby="invite-title">
      <div className="invite-modal">
        <button type="button" className="invite-close" onClick={()=>setInviteOpen(false)} aria-label="إغلاق">×</button>
        <div className="invite-symbol"><UserPlus size={30}/></div>
        <p className="invite-kicker">شارك الخير مع من تحب</p>
        <h2 id="invite-title">دعوة صديق</h2>
        <p className="invite-intro">ادعُ أصدقاءك إلى متجر الأحمري، واكسب 3 ريالات عندما يصل إجمالي مشتريات الصديق المؤكدة والمستلمة إلى 15 ريالاً.</p>
        {referralLoading&&<p className="invite-status">جارٍ تجهيز رمز دعوتك…</p>}
        {referralMessage&&<p className="invite-status invite-status-error" role="alert">{referralMessage}</p>}
        {referralInfo&&<>
          <div className="invite-code-card"><small>رمز دعوتك الخاص</small><strong>{referralInfo.referral_code}</strong></div>
          <div className="invite-stats"><div><b>{Number(referralInfo.successful_referrals)||0}</b><span>إحالات ناجحة</span></div><div><b>{formatRiyals(referralInfo.total_rewards)} ريال</b><span>إجمالي المكافآت</span></div></div>
          <button type="button" className="invite-share" onClick={shareReferral}><Phone size={19}/> مشاركة رابط الدعوة عبر واتساب</button>
        </>}
        <button type="button" className="invite-cancel" onClick={()=>setInviteOpen(false)}>إغلاق</button>
      </div>
    </div>}
    {complaintOpen&&<div className="complaint-overlay" role="dialog" aria-modal="true" aria-labelledby="complaint-title">
      <div className="complaint-modal">
        <button type="button" className="complaint-close" onClick={()=>setComplaintOpen(false)} aria-label="إغلاق">×</button>
        <div className="complaint-symbol">✉</div>
        <p className="complaint-kicker">نحن نهتم برأيك</p>
        <h2 id="complaint-title">شاركنا شكواك</h2>
        <p className="complaint-intro">نعتذر إذا لم تكن تجربتك كما تتمنى. اكتب لنا التفاصيل وسنحرص على متابعتها.</p>
        <div className="complaint-customer"><span>العميل</span><b>{customer?.name||name.trim()||'زائر المتجر'}</b><small>{customer?.phone||phone||'يمكنك إرسال الشكوى دون تسجيل بيانات'}</small></div>
        <label className="complaint-label" htmlFor="complaint-details">تفاصيل الشكوى</label>
        <textarea id="complaint-details" rows="5" maxLength="1200" value={complaintText} onChange={e=>{setComplaintText(e.target.value);setComplaintNotice('');}} placeholder="اكتب ما حدث، وسنستمع إليك باهتمام…" />
        <div className="complaint-bottom"><small>{complaintText.length}/1200</small><small>سيتم إرسالها عبر واتساب الموظف</small></div>
        {complaintNotice&&<p className="complaint-error" role="alert">{complaintNotice}</p>}
        <button type="button" className="complaint-send" onClick={sendComplaint}><Phone size={18}/> إرسال الشكوى</button>
        <button type="button" className="complaint-cancel" onClick={()=>setComplaintOpen(false)}>إلغاء</button>
        <small className="complaint-privacy">شكراً لمساعدتنا على تحسين خدمتنا 🌿</small>
      </div>
    </div>}
    {floatingGuideOpen&&<div className="floating-guide-overlay" role="dialog" aria-modal="true" aria-labelledby="floating-guide-title">
      <section className="floating-guide-modal">
        <button type="button" className="floating-guide-close" onClick={closeFloatingGuide} aria-label="إغلاق">×</button>
        <div className="floating-guide-mark">✨</div>
        <p className="floating-guide-kicker">تجربة تسوّق أسهل وأذكى</p>
        <h2 id="floating-guide-title">اكتشف الأزرار العائمة في المتجر</h2>
        <p className="floating-guide-intro">جهّزنا لك اختصارات تساعدك تتسوّق براحتك وتستفيد من خدمات المتجر.</p>
        <div className="floating-guide-list">
          <article className="floating-guide-item guide-cart"><span className="guide-icon">🛒</span><div><b>سلة مشترياتك</b><p>ينقلك مباشرة إلى سلتك لمراجعة الأصناف والكميات والإجمالي قبل إرسال الطلب.</p></div></article>
          <article className="floating-guide-item guide-invite"><span className="guide-icon">👥</span><div><b>دعوة صديق</b><p>شارك رابط دعوتك مع أصدقائك، واكسب 3 ريالات عندما يصل إجمالي مشتريات صديقك المؤكدة والمستلمة إلى 15 ريالاً.</p></div></article>
          <article className="floating-guide-item guide-budget"><span className="guide-icon">🧺</span><div><b>شكّل سلتك</b><p>حدد ميزانيتك، ثم وزّع المبلغ على المنتجات، وشاهد المتبقي من ميزانيتك قبل إضافة التشكيلة إلى السلة.</p></div></article>
          <article className="floating-guide-item guide-complaint"><span className="guide-icon">✉️</span><div><b>شكوى أو ملاحظة</b><p>أرسل ملاحظتك مباشرة إلى موظف المتجر عبر واتساب لمتابعتها والاهتمام بها.</p></div></article>
        </div>
        <button type="button" className="floating-guide-start" onClick={closeFloatingGuide}>تمام، ابدأ التسوّق</button>
        <small className="floating-guide-note">يمكنك استخدام هذه الأزرار في أي وقت أثناء التسوّق.</small>
      </section>
    </div>}
    <footer>خضار تموينات الأحمري · حي المنار</footer>
  </div>;
}
