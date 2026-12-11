import { useEffect, useMemo, useState } from 'react';
import { ShoppingBasket, Phone, Leaf } from 'lucide-react';
import { supabase, supabaseReady } from './supabase';

const fallback = [
  ['طماطم','veg',5],['خيار','veg',6],['بصل','veg',4],['بطاطس','veg',4],
  ['جزر','veg',5],['خس','veg',6],['فلفل رومي','veg',7],['كوسة','veg',5],
  ['باذنجان','veg',5],['ليمون','veg',6],['نعناع','veg',2],['بقدونس','veg',2],
  ['موز','fruit',7],['برتقال','fruit',6],['تفاح أحمر','fruit',9],['تفاح أخضر','fruit',9],
  ['عنب','fruit',12],['مانجو','fruit',10],['فراولة','fruit',14],['بطيخ','fruit',8],
  ['شمام','fruit',7],['كيوي','fruit',11],['كمثرى','fruit',9],['رمان','fruit',10]
].map((p,i)=>({id:'local-'+i,name:p[0],category:p[1],price:p[2]}));

function readCustomer() {
  try {
    const saved = localStorage.getItem('ahmari_customer');
    return saved ? JSON.parse(saved) : null;
  } catch { return null; }
}

export default function App() {
  const [products,setProducts] = useState(fallback);
  const [staff,setStaff] = useState([]);
  const [qty,setQty] = useState({});
  const [customer,setCustomer] = useState(readCustomer);
  const [name,setName] = useState(()=>readCustomer()?.name || '');
  const [phone,setPhone] = useState(()=>readCustomer()?.phone || '');
  const [notice,setNotice] = useState('');
  const [loading,setLoading] = useState(true);

  useEffect(()=>{
    let live=true;
    (async()=>{
      if(!supabaseReady){setNotice('تعذر الاتصال بالخدمة حالياً. حاول مرة أخرى لاحقاً.');setLoading(false);return;}
      const [p,s]=await Promise.all([
        supabase.from('products').select('id,name,category,price,image_url').eq('active',true).order('name'),
        supabase.from('staff').select('name,phone,shift_key,start_time,end_time').eq('active',true)
      ]);
      if(!live)return;
      if(p.error)setNotice('تعذر تحميل المنتجات: '+p.error.message);
      else if(p.data?.length)setProducts(p.data);
      if(!s.error)setStaff(s.data||[]);
      setLoading(false);
    })();
    return()=>{live=false;};
  },[]);

  const total=useMemo(()=>products.reduce((a,p)=>a+(Number(qty[p.id])||0)*Number(p.price),0),[products,qty]);
  const shift=()=>{
    const m=new Date().getHours()*60+new Date().getMinutes();
    const active=staff.find(s=>{
      const [h,mi]=s.start_time.split(':').map(Number);
      const [eh,em]=s.end_time.split(':').map(Number);
      return m>=h*60+mi&&m<eh*60+em;
    });
    return active||staff[0];
  };
  const employee=shift();

  async function order(){
    if(!name.trim())return setNotice('اكتب اسمك أولاً');
    if(!/^05\d{8}$/.test(phone))return setNotice('أدخل رقم جوال سعودي صحيح يبدأ بـ 05');
    const chosen=products.filter(p=>Number(qty[p.id])>0);
    if(!chosen.length)return setNotice('اختر المنتجات أولاً');
    if(!supabaseReady)return setNotice('تعذر الاتصال بالخدمة حالياً');
    const {data:o,error:e}=await supabase.from('orders').insert({
      customer_name:name.trim(),customer_phone:phone,shift_key:employee?.shift_key||'morning',
      staff_name:employee?.name||null,total,expected_points:Math.floor(total/20),status:'new'
    }).select('id').single();
    if(e)return setNotice('فشل حفظ الطلب: '+e.message);
    const rows=chosen.map(p=>({
      order_id:o.id,product_id:String(p.id).startsWith('local-')?null:p.id,
      product_name:p.name,quantity:Number(qty[p.id]),unit_price:Number(p.price),
      line_total:Number(qty[p.id])*Number(p.price)
    }));
    const {error:ie}=await supabase.from('order_items').insert(rows);
    if(ie)return setNotice('حُفظ الطلب لكن تعذر حفظ الأصناف: '+ie.message);
    const saved={name:name.trim(),phone};
    localStorage.setItem('ahmari_customer',JSON.stringify(saved));
    setCustomer(saved);
    if(employee?.phone){
      const text=chosen.map(p=>p.name+' × '+qty[p.id]+' = '+Number(qty[p.id])*Number(p.price)+' ريال').join('\n');
      window.open('https://wa.me/'+employee.phone+'?text='+encodeURIComponent('طلب جديد من '+name+' - '+phone+'\n'+text+'\nالإجمالي '+total+' ريال'),'_blank');
    }
    setNotice('تم حفظ الطلب بنجاح'+(employee?' وإرساله للموظف':''));
    setQty({});
  }

  return <div className="page" dir="rtl">
    <header>
      <div className="brand"><Leaf/> خضار تموينات الأحمري</div>
      <p>حي المنار · طازج يومياً</p>
    </header>
    <main>
      <h1><ShoppingBasket/> اطلب من الأحمري</h1>
      <p>اختر الكمية بالكيلو ثم أرسل طلبك.</p>
      {loading&&<p>جارٍ تحميل المنتجات…</p>}
      {['veg','fruit'].map(cat=><section key={cat}>
        <h2>{cat==='veg'?'الخضار':'الفواكه'}</h2>
        <div className="grid">{products.filter(p=>p.category===cat).map(p=><article key={p.id}>
          <div className="pic">{p.image_url?<img src={p.image_url} alt={p.name}/>:<span>{p.category==='veg'?'🥬':'🍎'}</span>}</div>
          <b>{p.name}</b>
          <span>{Number(p.price).toFixed(2)} ريال / كيلو</span>
          <div className="qty">
            <button onClick={()=>setQty(q=>({...q,[p.id]:Math.max(0,(q[p.id]||0)-1)}))}>−</button>
            <strong>{qty[p.id]||0}</strong>
            <button onClick={()=>setQty(q=>({...q,[p.id]:Math.min(99,(q[p.id]||0)+1)}))}>+</button>
          </div>
        </article>)}</div>
      </section>)}
      <section className="customer">
        <h2>بيانات الطلب</h2>
        {customer
          ? <div className="saved-customer"><b>مرحباً {customer.name}</b><span>رقم الجوال: {customer.phone}</span><small>تم حفظ بياناتك، لن نطلبها منك مرة أخرى على هذا الجهاز.</small></div>
          : <>
              <input value={name} onChange={e=>setName(e.target.value)} placeholder="اسم العميل"/>
              <input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="رقم الجوال 05xxxxxxxx" maxLength="10" inputMode="tel"/>
            </>
        }
        <div className="total">الإجمالي: {total.toFixed(2)} ريال</div>
        <button className="send" onClick={order}><Phone/> حفظ الطلب وإرساله</button>
      </section>
      {notice&&<div className="notice">{notice}</div>}
    </main>
    <footer>خضار تموينات الأحمري · حي المنار</footer>
  </div>;
}
