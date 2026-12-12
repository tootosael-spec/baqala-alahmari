import { useEffect, useState } from 'react';
import { Download, X, Smartphone } from 'lucide-react';
import './install-pwa.css';

export default function InstallPWA() {
  const [installEvent, setInstallEvent] = useState(null);
  const [installed, setInstalled] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const isEmployee = window.location.pathname.startsWith('/employee');
  const appName = isEmployee ? 'تطبيق موظفي الأحمري' : 'متجر تموينات الأحمري';

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    let saved = false;
    try { saved = localStorage.getItem('ahmari_pwa_installed') === 'yes'; } catch {}
    if (standalone || saved) setInstalled(true);

    const onPrompt = event => {
      event.preventDefault();
      setInstallEvent(event);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
      setHelpOpen(false);
      try { localStorage.setItem('ahmari_pwa_installed', 'yes'); } catch {}
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function install() {
    if (!installEvent) {
      setHelpOpen(true);
      return;
    }
    installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice?.outcome === 'accepted') {
      setInstalled(true);
      try { localStorage.setItem('ahmari_pwa_installed', 'yes'); } catch {}
    }
    setInstallEvent(null);
  }

  if (installed) return null;
  return <>
    <button type="button" className="pwa-install-fab" onClick={install} aria-label={'تثبيت ' + appName}>
      <span className="pwa-install-icon"><Download size={19}/></span>
      <span>تثبيت التطبيق</span>
      <i aria-hidden="true"/>
    </button>
    {helpOpen && <div className="pwa-install-overlay" role="dialog" aria-modal="true" aria-labelledby="pwa-install-title">
      <section className="pwa-install-dialog">
        <button type="button" className="pwa-install-close" onClick={()=>setHelpOpen(false)} aria-label="إغلاق"><X size={20}/></button>
        <div className="pwa-install-symbol"><Smartphone size={27}/></div>
        <h2 id="pwa-install-title">تثبيت {appName}</h2>
        <p>من قائمة المتصفح اضغط على «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق»، ثم أكّد الإضافة.</p>
        <button type="button" className="pwa-install-confirm" onClick={()=>setHelpOpen(false)}>حسناً</button>
      </section>
    </div>}
  </>;
}
