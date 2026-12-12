import { useEffect, useState } from 'react';
import { supabase, supabaseReady } from './supabase';
import { LogOut, RefreshCw, CheckCircle, PackageCheck, Truck, Store, Eye, EyeOff } from 'lucide-react';
import './employee.css';

const money=n=>Math.round(Number(n)||0).toLocaleString('ar-SA',{maximumFractionDigits:0});
const statusText={new:'طلب جديد',confirmed:'تم استلام الطلب',ready:'جاهز للاستلام / التوصيل',completed:'مكتمل'};
const methodText={pickup:'استلام من المحل',delivery:'توصيل للعميل'};
const normalizePhone=value=>{const d=String(value||'').replace(/\D/g,'');return d.startsWith('05')?'966'+d.slice(1):d.startsWith('5')?'966'+d:d;};
const employeeLoginEmail=value=>'employee-'+normalizePhone(value)+'@staff.ahmari.invalid';

export default function EmployeeApp(){
 const [phone,setPhone]=useState('');
 const [password,setPassword]=useState('');
 const [session,setSession]=useState(null);
 const [staff,setStaff]=useState(null);
 const [orders,setOrders]=useState([]);
 const [methods,setMethods]=useState({});
 const [message,setMessage]=useState('');
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState('');
 const [productSearch,setProductSearch]=useState('');
 const [products,setProducts]=useState([]);
 const [productBusy,setProductBusy]=useState('');
 const [priceDrafts,setPriceDrafts]=useState({});
 const [priceBusy,setPriceBusy]=useState('');
 const [activeTab,setActiveTab]=useState('orders');

 useEffect(()=>{let live=true;(async()=>{
  if(!supabaseReady){setMessage('الاتصال بقاعدة البيانات غير جاهز.');setLoading(false);return;}
  let timeoutId;
  const timeout=new Promise((_,reject)=>{timeoutId=setTimeout(()=>reject(new Error('تأخر الاتصال بخدمة تسجيل الدخول. تحقق من الإنترنت ثم أعد تحميل الصفحة.')),10000);});
  try {
   const {data:{session:s}}=await Promise.race([supabase.auth.getSession(),timeout]);
   if(s?.user){if(live)await verifyEmployee(s);}
   else if(live)setLoading(false);
  } catch(error) {
   if(live){setMessage(error?.message||'تعذر التحقق من جلسة الموظف.');setLoading(false);}
  } finally {clearTimeout(timeoutId);}
 })();return()=>{live=false};},[]);

 async function verifyEmployee(s){
  setLoading(true);setMessage('');
  let timeoutId;
  const request=supabase.from('staff').select('id,name,employee_number,shift_key,start_time,end_time,active,portal_enabled').eq('auth_user_id',s.user.id).eq('active',true).eq('portal_enabled',true).maybeSingle();
  const timeout=new Promise((_,reject)=>{timeoutId=setTimeout(()=>reject(new Error('انتهت مهلة التحقق من صلاحية الموظف. أعد المحاولة بعد التأكد من الإنترنت.')),12000);});
  try {
   const {data,error}=await Promise.race([request,timeout]);
   if(error||!data){setSession(null);setStaff(null);setMessage('هذا الحساب غير مفعّل من الإدارة أو أن الموظف موقوف. راجع المدير.');return;}
   setSession(s);setStaff(data);await Promise.all([loadOrders(data),loadProducts()]);
  } catch(error) {setMessage(error?.message||'تعذر التحقق من حساب الموظف.');}
  finally {clearTimeout(timeoutId);setLoading(false);}
 }

 async function login(e){e.preventDefault();const normalized=normalizePhone(phone);if(!/^9665\d{8}$/.test(normalized)){setMessage('أدخل رقم جوال سعودي صحيح يبدأ بـ 05 أو 9665.');return;}setLoading(true);setMessage('');
  const {data,error}=await supabase.auth.signInWithPassword({email:employeeLoginEmail(normalized),password});
  if(error){setMessage('تعذر الدخول. تحقق من رقم الجوال وكلمة المرور أو راجع الإدارة.');setLoading(false);return;}
  await verifyEmployee(data.session);
 }
 async function logout(){await supabase.auth.signOut();setSession(null);setStaff(null);setOrders([]);setPassword('');}

 useEffect(()=>{if(!staff)return;const timer=window.setInterval(()=>{loadOrders(staff);loadProducts();},10000);return()=>window.clearInterval(timer);},[staff]);

 async function loadProducts(){
  const {data,error}=await supabase.from('products').select('id,name,category,price,image_url,active,store_available').eq('active',true).order('name');
  if(error){setMessage('تعذر تحميل المنتجات: '+error.message);return;}
  setProducts(data||[]);
 }
 async function toggleProductAvailability(product){
  const next=!product.store_available;
  setProductBusy(product.id);setMessage('');
  const {data,error}=await supabase.rpc('set_product_store_availability',{p_product_id:product.id,p_available:next});
  setProductBusy('');
  if(error){setMessage('تعذر تحديث ظهور المنتج: '+error.message);return;}
  setProducts(current=>current.map(p=>p.id===product.id?{...p,store_available:!!data}:p));
  setMessage(next?'تم إظهار '+product.name+' للزبائن.':'تم إخفاء '+product.name+' من المتجر.');
 }

 async function saveProductPrice(product){
  const raw=String(priceDrafts[product.id]??product.price).trim();
  if(!/^\\d+$/.test(raw)){setMessage('أدخل السعر بالريال الصحيح دون هللات.');return;}
  const next=Number(raw);
  if(!Number.isSafeInteger(next)){setMessage('السعر المدخل غير صالح.');return;}
  if(next===Number(product.price)){setMessage('السعر لم يتغير.');return;}
  const accepted=window.confirm('تأكيد تغيير سعر '+product.name+'؟\nالسعر السابق: '+money(product.price)+' ريال\nالسعر الجديد: '+money(next)+' ريال');
  if(!accepted)return;
  setPriceBusy(product.id);setMessage('');
  const {data,error}=await supabase.rpc('set_product_price_by_staff',{p_product_id:product.id,p_new_price:next});
  setPriceBusy('');
  if(error){setMessage('تعذر حفظ السعر: '+error.message);return;}
  const saved=Number(data??next);
  setProducts(current=>current.map(p=>p.id===product.id?{...p,price:saved}:p));
  setPriceDrafts(current=>({...current,[product.id]:String(saved)}));
  setMessage('تم تحديث سعر '+product.name+' إلى '+money(saved)+' ريال. سيظهر السعر الجديد للزبائن تلقائياً.');
 }

 async function loadOrders(person=staff){
  if(!person)return;
  let timeoutId;
  const request=supabase.from('orders').select('id,customer_name,customer_phone,total,redeemed_balance,status,fulfillment_method,created_at,prepared_at,delivered_at,order_items(product_name,quantity,unit_price,line_total)').eq('staff_id',person.id).in('status',['new','confirmed','ready','completed']).order('created_at',{ascending:false}).limit(100);
  const timeout=new Promise((_,reject)=>{timeoutId=setTimeout(()=>reject(new Error('انتهت مهلة تحميل الطلبات. اضغط تحديث بعد التأكد من الإنترنت.')),12000);});
  try {
   const {data,error}=await Promise.race([request,timeout]);
   if(error){setMessage('تعذر تحميل الطلبات: '+error.message);return;}
   setOrders(data||[]);
  } catch(error) {setMessage(error?.message||'تعذر تحميل الطلبات.');}
  finally {clearTimeout(timeoutId);}
 }
 async function changeOrder(o,changes){
  setBusy(o.id);setMessage('');
  const {error}=await supabase.from('orders').update(changes).eq('id',o.id);
  setBusy('');
  if(error){setMessage('تعذر تحديث الطلب: '+error.message);return;}
  if(changes.status==='completed')setMessage('تم تأكيد التسليم. تم تحديث رصيد العميل تلقائياً.');
  else if(changes.status==='ready')setMessage('تم تسجيل تجهيز الطلب وتحديد طريقة الاستلام.');
  await loadOrders();
 }

 if(loading)return <div className="employee-page" dir="rtl"><div className="employee-panel">جارٍ التحميل…</div></div>;
 if(!session||!staff)return <div className="employee-page" dir="rtl"><form className="employee-login" onSubmit={login}>
  <div className="employee-mark"><Store size={28}/></div><h1>صفحة موظفي تموينات الأحمري</h1><p>تسجيل دخول الموظف</p>
  <label>رقم الجوال المسجل لدى الإدارة<input type="tel" required inputMode="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="05xxxxxxxx أو 9665xxxxxxxx" autoComplete="username"/></label>
  <label>كلمة المرور<input type="password" required minLength={8} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"/></label>
  <button className="employee-primary" disabled={loading}>دخول الموظف</button>
  {message&&<p className="employee-message">{message}</p>}
  <small>حساب الموظف ينشأ من الإدارة فقط. إذا نسيت كلمة المرور، اطلب من المدير تعيين كلمة مرور جديدة. لا تُرسل رسائل SMS.</small>
 </form></div>;

 const active=orders.filter(o=>o.status!=='completed');
 const done=orders.filter(o=>o.status==='completed');
 const matchesOrder=o=>!productSearch.trim()||(o.order_items||[]).some(it=>String(it.product_name||'').toLocaleLowerCase('ar').includes(productSearch.trim().toLocaleLowerCase('ar')));
 const visibleActive=active.filter(matchesOrder);
 const visibleDone=done.filter(matchesOrder);
 return <div className="employee-page" dir="rtl">
  <header className="employee-header"><div><h1>تموينات الأحمري</h1><p>مرحباً {staff.name} · رقم الموظف {staff.employee_number||'—'}</p><small>{staff.shift_key==='morning'?'الوردية الصباحية':'الوردية المسائية'} · {String(staff.start_time).slice(0,5)} - {String(staff.end_time).slice(0,5)}</small></div><button className="employee-logout" onClick={logout}><LogOut size={16}/> خروج</button></header>
  <main className="employee-main">
   <div className="employee-toolbar"><div><h2>{activeTab==='orders'?'إدارة الطلبات':'إدارة المنتجات'}</h2><small>اختر القسم الذي تريد إدارته</small></div><button className="employee-refresh" onClick={()=>loadOrders()}><RefreshCw size={16}/> تحديث</button></div>
   {message&&<div className="employee-message">{message}</div>}
   <nav className="employee-section-tabs" aria-label="أقسام صفحة الموظف">
    <button type="button" className={activeTab==='orders'?'active':''} aria-pressed={activeTab==='orders'} onClick={()=>setActiveTab('orders')}>الطلبات <span>{active.length}</span></button>
    <button type="button" className={activeTab==='products'?'active':''} aria-pressed={activeTab==='products'} onClick={()=>setActiveTab('products')}>المنتجات <span>{products.length}</span></button>
   </nav>
   {activeTab==='products'&&(
    <div className="employee-tab-panel">
             <section className="employee-stock-section"><div className="employee-stock-heading"><h2>إدارة المنتجات والأسعار</h2><small>اضغط على الصورة لإظهار المنتج أو إخفائه، ويمكنك تعديل سعره مباشرة.</small></div><div className="employee-stock-grid">{products.map(p=><article key={p.id} className={'employee-stock-card '+(p.store_available?'is-available':'is-unavailable')}><button type="button" className="employee-stock-image-button" disabled={productBusy===p.id} onClick={()=>toggleProductAvailability(p)} aria-label={p.store_available?'إخفاء '+p.name:'إظهار '+p.name}><span className="employee-stock-image">{p.image_url?<img src={p.image_url} alt={p.name}/>:<span>🥬</span>}<i>{p.store_available?<Eye size={15}/>:<EyeOff size={15}/>}</i></span></button><b>{p.name}</b><small>{p.store_available?'ظاهر للزبائن':'مخفي من المتجر'}</small><div className="employee-price-edit"><label>السعر الحالي: <strong>{money(p.price)} ريال</strong></label><input type="text" inputMode="numeric" value={priceDrafts[p.id]??String(p.price)} onChange={e=>setPriceDrafts(current=>({...current,[p.id]:e.target.value.replace(/[^0-9]/g,'')}))} aria-label={'السعر الجديد لـ '+p.name} placeholder="السعر بالريال"/><button type="button" disabled={priceBusy===p.id} onClick={()=>saveProductPrice(p)}>{priceBusy===p.id?'جارٍ الحفظ…':'حفظ السعر'}</button></div></article>)}</div>{!products.length&&<div className="employee-empty">لا توجد منتجات مفعّلة حالياً.</div>}</section>
    </div>
   )}
   {activeTab==='orders'&&(
    <div className="employee-tab-panel">
   <div className="employee-stats"><div><b>{orders.filter(o=>o.status==='new').length}</b><span>جديدة</span></div><div><b>{orders.filter(o=>o.status==='confirmed').length}</b><span>قيد التجهيز</span></div><div><b>{orders.filter(o=>o.status==='ready').length}</b><span>جاهزة</span></div><div><b>{done.length}</b><span>مكتملة</span></div></div>
             <input className="employee-product-search" type="search" value={productSearch} onChange={e=>setProductSearch(e.target.value)} placeholder="ابحث داخل الطلبات باسم المنتج…" aria-label="البحث باسم المنتج في الطلبات" />
        <div className="employee-order-groups">
         {[
          {key:'new',title:'الطلبات الجديدة',items:visibleActive.filter(o=>o.status==='new')},
          {key:'confirmed',title:'قيد التجهيز',items:visibleActive.filter(o=>o.status==='confirmed')},
          {key:'ready',title:'الطلبات الجاهزة',items:visibleActive.filter(o=>o.status==='ready')},
         ].map(group=><section className="employee-order-group" key={group.key}>
          <h2>{group.title} <span>{group.items.length}</span></h2>
          <div className="employee-orders-scroll">
           {!group.items.length&&<div className="employee-empty">{productSearch.trim()?'لا توجد طلبات مطابقة.':'لا توجد طلبات في هذه المجموعة.'}</div>}
           {group.items.map(o=><article className="employee-order" key={o.id}>
            <div className="employee-order-top"><b>{o.customer_name}</b><strong>{money(o.total)} ريال</strong></div>
            <div className="employee-order-meta"><span>{o.customer_phone}</span><span>{new Date(o.created_at).toLocaleString('ar-SA')}</span></div>
            <div className="employee-status">{statusText[o.status]||o.status}</div>
            <div className="employee-items">{(o.order_items||[]).map((it,i)=><div key={i}><span>{it.product_name} × {Number(it.quantity).toFixed(2)}</span><b>{money(it.line_total)} ريال</b></div>)}</div>
            <div className="employee-order-total"><span>الرصيد المستخدم: {money(o.redeemed_balance)} ريال</span><b>المتبقي: {money(Math.max(0,Number(o.total)-Number(o.redeemed_balance)))} ريال</b></div>
            {o.status==='new'&&<button className="employee-primary" disabled={busy===o.id} onClick={()=>changeOrder(o,{status:'confirmed'})}><CheckCircle size={17}/> استلام الطلب وبدء التجهيز</button>}
            {o.status==='confirmed'&&<div className="employee-prepare"><label>طريقة استلام العميل<select value={methods[o.id]||'pickup'} onChange={e=>setMethods(v=>({...v,[o.id]:e.target.value}))}><option value="pickup">استلام من المحل</option><option value="delivery">توصيل للعميل (تنسيق مع العميل)</option></select></label><button className="employee-primary" disabled={busy===o.id} onClick={()=>changeOrder(o,{status:'ready',fulfillment_method:methods[o.id]||'pickup'})}><PackageCheck size={17}/> تم تجهيز الطلب</button></div>}
            {o.status==='ready'&&<div className="employee-ready"><p>{o.fulfillment_method==='delivery'?<Truck size={17}/>:<Store size={17}/>} {methodText[o.fulfillment_method]||'حدد طريقة الاستلام'}</p><button className="employee-primary" disabled={busy===o.id} onClick={()=>changeOrder(o,{status:'completed'})}><CheckCircle size={17}/> تأكيد تسليم الطلب للعميل</button></div>}
           </article>)}
          </div>
         </section>)}
         <section className="employee-order-group employee-completed-group">
          <h2>الطلبات المكتملة <span>{visibleDone.length}</span></h2>
          <div className="employee-orders-scroll">
           {!visibleDone.length&&<div className="employee-empty">{productSearch.trim()?'لا توجد طلبات مطابقة.':'لا توجد طلبات مكتملة حالياً.'}</div>}
           {visibleDone.slice(0,30).map(o=><article className="employee-order employee-order-done" key={o.id}><div className="employee-order-top"><b>{o.customer_name}</b><strong>{money(o.total)} ريال</strong></div><span>{o.customer_phone} · {new Date(o.created_at).toLocaleString('ar-SA')}</span><span>{methodText[o.fulfillment_method]||'طريقة الاستلام غير مسجلة'} · مكتمل</span><small>تم تسجيل التسليم {o.delivered_at?new Date(o.delivered_at).toLocaleString('ar-SA'):''}</small></article>)}
          </div>
         </section>
        </div>
    </div>
   )}
  </main>
 </div>;
}
