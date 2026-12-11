import { useEffect, useState } from 'react';
import { supabase, supabaseReady } from './supabase';
import { LogOut, Package, Users, ClipboardList, Plus, Save, Eye, EyeOff, Trash2, CheckCircle, RefreshCw } from 'lucide-react';
import './admin.css';

const ADMIN_EMAIL = 'alialnhdyy@gmail.com';
const blankProduct = { name:'', category:'veg', price:'', sale_type:'kg', image_url:'', active:true };
const blankStaff = { employee_number:'', name:'', phone:'', shift_key:'morning', start_time:'08:00', end_time:'16:00', active:true };
const money = n => Number(n || 0).toFixed(2);
const timeText = t => String(t || '').slice(0,5);

export default function AdminApp() {
  const [session,setSession] = useState(null);
  const [loading,setLoading] = useState(true);
  const [loginEmail,setLoginEmail] = useState(ADMIN_EMAIL);
  const [password,setPassword] = useState('');
  const [message,setMessage] = useState('');
  const [tab,setTab] = useState('staff');
  const [products,setProducts] = useState([]);
  const [staff,setStaff] = useState([]);
  const [pending,setPending] = useState([]);
  const [completed,setCompleted] = useState([]);
  const [productForm,setProductForm] = useState(blankProduct);
  const [editingProduct,setEditingProduct] = useState(null);
  const [staffForm,setStaffForm] = useState(blankStaff);
  const [editingStaff,setEditingStaff] = useState(null);
  const [saving,setSaving] = useState(false);

  useEffect(() => {
    if (!supabaseReady) { setMessage('إعداد الاتصال بقاعدة البيانات غير مكتمل.'); setLoading(false); return; }
    supabase.auth.getSession().then(({data}) => {
      const s = data.session;
      if (s?.user?.email?.toLowerCase() === ADMIN_EMAIL) setSession(s);
      else if (s) supabase.auth.signOut();
      setLoading(false);
    });
    const { data:{ subscription } } = supabase.auth.onAuthStateChange((_event,s) => {
      if (s?.user?.email?.toLowerCase() === ADMIN_EMAIL) setSession(s);
      else setSession(null);
    });
    return () => subscription.unsubscribe();
  },[]);

  useEffect(() => { if (session) loadAll(); },[session]);

  async function login(e) {
    e.preventDefault(); setMessage('');
    if (loginEmail.trim().toLowerCase() !== ADMIN_EMAIL) return setMessage('هذا البريد غير مخوّل للإدارة.');
    const {data,error} = await supabase.auth.signInWithPassword({email:ADMIN_EMAIL,password});
    if (error) return setMessage('تعذر الدخول: '+error.message);
    if (data.user?.email?.toLowerCase() !== ADMIN_EMAIL) { await supabase.auth.signOut(); return setMessage('هذا الحساب غير مخوّل.'); }
    setSession(data.session); setPassword('');
  }

  async function resetPassword() {
    setMessage('');
    const {error} = await supabase.auth.resetPasswordForEmail(ADMIN_EMAIL,{redirectTo:window.location.origin+'/admin'});
    setMessage(error ? 'تعذر إرسال رابط استعادة كلمة المرور: '+error.message : 'تم إرسال رابط استعادة كلمة المرور إلى بريد المدير إذا كان الحساب مسجلاً.');
  }

  async function loadAll() {
    setLoading(true); setMessage('');
    const [p,s,n,c] = await Promise.all([
      supabase.from('products').select('*').order('name'),
      supabase.from('staff').select('*').order('shift_key'),
      supabase.from('orders').select('id,customer_name,customer_phone,total,created_at,staff_name,shift_key,redeemed_balance,status').in('status',['new','confirmed']).order('created_at',{ascending:false}),
      supabase.from('orders').select('id,customer_name,customer_phone,total,created_at,staff_name,shift_key,earned_balance,redeemed_balance,order_items(product_name,quantity,unit_price,line_total)').eq('status','completed').order('created_at',{ascending:false}).limit(200)
    ]);
    const errors=[p.error,s.error,n.error,c.error].filter(Boolean);
    if(errors.length) setMessage('تعذر تحميل بعض البيانات: '+errors[0].message);
    setProducts(p.data||[]); setStaff(s.data||[]); setPending(n.data||[]); setCompleted(c.data||[]);
    setLoading(false);
  }

  function editProduct(p) {
    setEditingProduct(p.id);
    setProductForm({name:p.name,category:p.category,price:String(p.price),sale_type:p.sale_type||'kg',image_url:p.image_url||'',active:p.active});
    setTab('products');
    window.scrollTo({top:0,behavior:'smooth'});
  }
  async function saveProduct(e) {
    e.preventDefault(); setSaving(true); setMessage('');
    const payload={...productForm,price:Number(productForm.price)};
    const result=editingProduct
      ? await supabase.from('products').update(payload).eq('id',editingProduct)
      : await supabase.from('products').insert(payload);
    setSaving(false);
    if(result.error) return setMessage('تعذر حفظ المنتج: '+result.error.message);
    setProductForm(blankProduct); setEditingProduct(null); setMessage('تم حفظ المنتج.'); await loadAll();
  }
  async function removeProduct(p) {
    if(!window.confirm('حذف المنتج؟ إذا كان مرتبطاً بطلبات سابقة فسيتم إخفاؤه بدلاً من حذفه.')) return;
    const {error}=await supabase.from('products').delete().eq('id',p.id);
    if(error) {
      const archived=await supabase.from('products').update({active:false}).eq('id',p.id);
      if(archived.error) return setMessage('تعذر حذف أو إخفاء المنتج: '+archived.error.message);
      setMessage('المنتج مرتبط بسجل طلبات؛ تم إخفاؤه وحفظ سجل الطلبات.');
    } else setMessage('تم حذف المنتج.');
    await loadAll();
  }
  async function toggleProduct(p) {
    const {error}=await supabase.from('products').update({active:!p.active}).eq('id',p.id);
    if(error) return setMessage('تعذر تغيير حالة المنتج: '+error.message);
    await loadAll();
  }

  function editStaff(s) {
    setEditingStaff(s.id);
    setStaffForm({employee_number:s.employee_number||'',name:s.name||'',phone:s.phone||'',shift_key:s.shift_key,start_time:timeText(s.start_time),end_time:timeText(s.end_time),active:s.active});
    setTab('staff');
  }
  async function saveStaff(e) {
    e.preventDefault(); setSaving(true); setMessage('');
    const payload={...staffForm,employee_number:staffForm.employee_number.trim(),name:staffForm.name.trim(),phone:staffForm.phone.replace(/\\D/g,'')};
    const result=editingStaff
      ? await supabase.from('staff').update(payload).eq('id',editingStaff)
      : await supabase.from('staff').insert(payload);
    setSaving(false);
    if(result.error) return setMessage('تعذر حفظ الموظف: '+result.error.message);
    setStaffForm(blankStaff); setEditingStaff(null); setMessage('تم حفظ بيانات الموظف وربط واتساب الوردية.'); await loadAll();
  }
  async function deactivateStaff(s) {
    if(!window.confirm('إيقاف هذا الموظف عن استقبال الطلبات؟')) return;
    const {error}=await supabase.from('staff').update({active:false}).eq('id',s.id);
    if(error) return setMessage('تعذر إيقاف الموظف: '+error.message);
    await loadAll();
  }
  async function completeOrder(o) {
    if(!window.confirm('هل تؤكد أن العميل استلم الطلب بالكامل؟ عند التأكيد سيُخصم الرصيد المستخدم وتُضاف مكافأة 5%.')) return;
    const {error}=await supabase.from('orders').update({status:'completed'}).eq('id',o.id).in('status',['new','confirmed']);
    if(error) return setMessage('تعذر تأكيد الاستلام: '+error.message);
    setMessage('تم تأكيد الاستلام وتحديث رصيد العميل.'); await loadAll();
  }

  if (loading && !session) return <div className="admin-shell"><p>جارٍ التحميل…</p></div>;
  if (!session) return <div className="admin-shell"><form className="admin-login" onSubmit={login}>
    <h1>إدارة تموينات الأحمري</h1><p>تسجيل دخول المدير</p>
    <label>البريد الإلكتروني</label><input type="email" value={loginEmail} onChange={e=>setLoginEmail(e.target.value)} required />
    <label>كلمة المرور</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password"/>
    <button className="primary" type="submit">دخول الإدارة</button>
    <button className="link-button" type="button" onClick={resetPassword}>نسيت كلمة المرور؟</button>
    {message&&<p className="admin-message">{message}</p>}
    <small>الدخول مخصص للبريد الإداري المعتمد فقط.</small>
  </form></div>;

  return <div className="admin-shell" dir="rtl">
    <header className="admin-header"><div><h1>إدارة تموينات الأحمري</h1><small>{ADMIN_EMAIL}</small></div><button className="outline" onClick={()=>supabase.auth.signOut()}><LogOut size={17}/> خروج</button></header>
    <nav className="admin-tabs">
      <button className={tab==='staff'?'selected':''} onClick={()=>setTab('staff')}><Users size={17}/> الموظفون</button>
      <button className={tab==='products'?'selected':''} onClick={()=>setTab('products')}><Package size={17}/> المنتجات</button>
      <button className={tab==='orders'?'selected':''} onClick={()=>setTab('orders')}><ClipboardList size={17}/> الطلبات والتقارير</button>
      <button className="refresh" onClick={loadAll}><RefreshCw size={16}/> تحديث</button>
    </nav>
    {message&&<div className="admin-message">{message}</div>}

    {tab==='staff'&&<section className="admin-section">
      <h2>إدارة الموظفين</h2>
      <form className="admin-form" onSubmit={saveStaff}>
        <h3>{editingStaff?'تعديل بيانات الموظف':'إضافة موظف'}</h3>
        <label>رقم الموظف<input value={staffForm.employee_number} onChange={e=>setStaffForm({...staffForm,employee_number:e.target.value})} required placeholder="مثلاً 001"/></label>
        <label>اسم الموظف<input value={staffForm.name} onChange={e=>setStaffForm({...staffForm,name:e.target.value})} required/></label>
        <label>رقم واتساب الموظف<input value={staffForm.phone} onChange={e=>setStaffForm({...staffForm,phone:e.target.value})} required inputMode="tel" placeholder="9665xxxxxxxx"/></label>
        <label>الوردية<select value={staffForm.shift_key} onChange={e=>setStaffForm({...staffForm,shift_key:e.target.value})}><option value="morning">الصباحية</option><option value="evening">المسائية</option></select></label>
        <label>من<input type="time" value={staffForm.start_time} onChange={e=>setStaffForm({...staffForm,start_time:e.target.value})} required/></label>
        <label>إلى<input type="time" value={staffForm.end_time} onChange={e=>setStaffForm({...staffForm,end_time:e.target.value})} required/></label>
        <div className="form-actions"><button className="primary" disabled={saving}><Save size={16}/> حفظ الموظف</button>{editingStaff&&<button type="button" className="outline" onClick={()=>{setEditingStaff(null);setStaffForm(blankStaff)}}>إلغاء</button>}</div>
      </form>
      <h3>الموظفون المسجلون</h3>
      <div className="admin-list">{staff.map(s=><article className="admin-row" key={s.id}><div><b>موظف {s.employee_number||'—'} · {s.name}</b><span>{s.shift_key==='morning'?'الصباحية':'المسائية'}: {timeText(s.start_time)} إلى {timeText(s.end_time)}</span><span>واتساب: {s.phone}</span><span>{s.active?'نشط':'موقوف'}</span></div><div className="row-actions"><button className="outline" onClick={()=>editStaff(s)}>تعديل</button>{s.active&&<button className="danger" onClick={()=>deactivateStaff(s)}>إيقاف</button>}</div></article>)}</div>
      <small className="hint">يُحوّل الموقع الطلب تلقائياً إلى واتساب الموظف الذي تقع الساعة الحالية ضمن ورديته.</small>
    </section>}

    {tab==='products'&&<section className="admin-section">
      <h2>إدارة المنتجات</h2>
      <form className="admin-form" onSubmit={saveProduct}>
        <h3>{editingProduct?'تعديل المنتج':'إضافة منتج جديد'}</h3>
        <label>اسم المنتج<input value={productForm.name} onChange={e=>setProductForm({...productForm,name:e.target.value})} required/></label>
        <label>القسم<select value={productForm.category} onChange={e=>setProductForm({...productForm,category:e.target.value})}><option value="veg">الخضار</option><option value="fruit">الفواكه</option></select></label>
        <label>السعر (ريال)<input type="number" min="0" step="0.01" value={productForm.price} onChange={e=>setProductForm({...productForm,price:e.target.value})} required/></label>
        <label>طريقة البيع<select value={productForm.sale_type} onChange={e=>setProductForm({...productForm,sale_type:e.target.value})}><option value="kg">بالكيلو / بالمبلغ</option><option value="piece">بالحبة</option></select></label>
        <label className="wide">رابط صورة المنتج (اختياري)<input type="url" value={productForm.image_url} onChange={e=>setProductForm({...productForm,image_url:e.target.value})} placeholder="https://..."/></label>
        <div className="form-actions"><button className="primary" disabled={saving}><Save size={16}/> حفظ المنتج</button>{editingProduct&&<button type="button" className="outline" onClick={()=>{setEditingProduct(null);setProductForm(blankProduct)}}>إلغاء</button>}</div>
      </form>
      <div className="admin-list">{products.map(p=><article className="admin-row" key={p.id}><div><b>{p.name}</b><span>{p.category==='veg'?'خضار':'فواكه'} · {money(p.price)} ريال · {p.sale_type==='piece'?'بالحبة':'بالكيلو'}</span><span>{p.active?'ظاهر في المتجر':'مخفي'}</span></div><div className="row-actions"><button className="outline" onClick={()=>editProduct(p)}>تعديل</button><button className="outline" onClick={()=>toggleProduct(p)}>{p.active?<><EyeOff size={15}/> إخفاء</>:<><Eye size={15}/> إظهار</>}</button><button className="danger" onClick={()=>removeProduct(p)}><Trash2 size={15}/> حذف</button></div></article>)}</div>
    </section>}

    {tab==='orders'&&<section className="admin-section">
      <h2>الطلبات الواردة وتأكيد الاستلام</h2>
      {!pending.length&&<p className="empty">لا توجد طلبات بانتظار التأكيد.</p>}
      {pending.map(o=><article className="order-card" key={o.id}><div className="order-top"><b>{o.customer_name}</b><b>{money(o.total)} ريال</b></div><span>{o.customer_phone} · {o.status==='new'?'طلب جديد':'تم التأكيد'}</span><span>الموظف: {o.staff_name||'—'} · الوردية: {o.shift_key}</span><span>الرصيد المستخدم: {money(o.redeemed_balance)} ريال</span><span>{new Date(o.created_at).toLocaleString('ar-SA')}</span><button className="primary" onClick={()=>completeOrder(o)}><CheckCircle size={17}/> تأكيد استلام الطلب</button></article>)}
      <h2 className="report-title">تقارير الطلبات المكتملة</h2>
      <div className="report-summary"><b>عدد الطلبات: {completed.length}</b><b>إجمالي المبيعات: {money(completed.reduce((a,o)=>a+Number(o.total||0),0))} ريال</b><b>الرصيد المكتسب: {money(completed.reduce((a,o)=>a+Number(o.earned_balance||0),0))} ريال</b><b>الرصيد المستخدم: {money(completed.reduce((a,o)=>a+Number(o.redeemed_balance||0),0))} ريال</b></div>
      {!completed.length&&<p className="empty">لا توجد طلبات مكتملة حتى الآن.</p>}
      {completed.map(o=><article className="order-card" key={o.id}><div className="order-top"><b>{o.customer_name}</b><b>{money(o.total)} ريال</b></div><span>{o.customer_phone} · {new Date(o.created_at).toLocaleString('ar-SA')}</span><span>الموظف: {o.staff_name||'—'} · الوردية: {o.shift_key}</span><div className="order-items">{(o.order_items||[]).map((it,i)=><span key={i}>{it.product_name} · {Number(it.quantity).toFixed(2)} × {money(it.unit_price)} = {money(it.line_total)} ريال</span>)}</div><div className="balance-line"><span>الرصيد المستخدم: {money(o.redeemed_balance)} ريال</span><span>المكافأة المضافة: {money(o.earned_balance)} ريال</span></div></article>)}
    </section>}
    <footer className="admin-footer">لوحة إدارة تموينات الأحمري</footer>
  </div>;
}
