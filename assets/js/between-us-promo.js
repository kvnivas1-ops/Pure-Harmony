(() => {
  if (document.getElementById('ph-between-us-promo')) return;

  const path = window.location.pathname.replace(/\\/+$/, '');
  if (path.startsWith('/between-us') || path.startsWith('/pause')) return;

  const isBlog = path.startsWith('/resources/') && path !== '/resources';
  const promo = document.createElement('section');
  promo.id = 'ph-between-us-promo';
  promo.className = isBlog ? 'ph-bu-promo ph-bu-promo--sticky' : 'ph-bu-promo';
  promo.setAttribute('aria-label', 'Introducing Between Us, the AI marriage companion');
  promo.innerHTML = `
    <div class="ph-bu-promo__eyebrow">✨ INTRODUCING A NEW WAY TO WORK ON YOUR RELATIONSHIP</div>
    <h2>Meet Between Us, Your AI Marriage Companion.</h2>
    <p>Not ready to book a counselling session yet? Start with Between Us, our new AI-powered couple companion app, designed to help you and your partner understand each other better, navigate relationship challenges, and have more meaningful conversations.</p>
    <p class="ph-bu-promo__closer">A little guidance can make a big difference.</p>
    <a class="ph-bu-promo__button" href="https://pureharmony.in/between-us">Try Between Us <span aria-hidden="true">→</span></a>
    <p class="ph-bu-promo__note">A new experience by Pure Harmony, monitored by Ashwini Rao, Founder of Pure Harmony and practising Couple Therapist.</p>
    <button class="ph-bu-promo__dismiss" type="button" aria-label="Dismiss Between Us promotion">×</button>
  `;

  const style = document.createElement('style');
  style.id = 'ph-between-us-promo-styles';
  style.textContent = `
    .ph-bu-promo{position:relative;isolation:isolate;box-sizing:border-box;width:min(1100px,calc(100% - 40px));margin:34px auto;padding:28px 34px;border:1px solid rgba(189,172,207,.55);border-radius:22px;background:linear-gradient(115deg,#fbf7ff 0%,#f1faff 58%,#fff9e9 100%);box-shadow:0 14px 38px rgba(31,41,55,.07);color:#202536;font-family:inherit}
    .ph-bu-promo *{box-sizing:border-box}
    .ph-bu-promo__eyebrow{margin:0 36px 9px 0;color:#65547b;font-size:.72rem;font-weight:800;letter-spacing:.09em;line-height:1.5}
    .ph-bu-promo h2{margin:0 34px 10px 0;color:#202536;font-family:"Instrument Serif",Georgia,serif;font-size:clamp(1.65rem,3vw,2.25rem);font-weight:400;line-height:1.12}
    .ph-bu-promo p{max-width:850px;margin:0 0 12px;color:#4b5563;font-size:.93rem;line-height:1.65}
    .ph-bu-promo .ph-bu-promo__closer{margin-bottom:16px;color:#374151;font-weight:700}
    .ph-bu-promo__button{display:inline-flex;align-items:center;gap:10px;padding:11px 20px;border-radius:999px;background:#202536;color:#fff!important;font-size:.9rem;font-weight:700;text-decoration:none!important;box-shadow:0 7px 18px rgba(32,37,54,.15);transition:transform .18s ease,box-shadow .18s ease}
    .ph-bu-promo__button:hover{transform:translateY(-2px);box-shadow:0 10px 22px rgba(32,37,54,.2)}
    .ph-bu-promo .ph-bu-promo__note{margin:13px 0 0;color:#6b6475;font-size:.76rem;line-height:1.5}
    .ph-bu-promo__dismiss{position:absolute;top:12px;right:14px;width:30px;height:30px;border:0;border-radius:50%;background:rgba(255,255,255,.75);color:#5b5564;font-size:21px;line-height:1;cursor:pointer}
    .ph-bu-promo__dismiss:hover{background:#fff}
    .ph-bu-promo--sticky{position:fixed;z-index:30;top:145px;right:22px;width:290px;margin:0;padding:22px 20px 20px;border-radius:18px;box-shadow:0 18px 48px rgba(31,41,55,.16)}
    .ph-bu-promo--sticky .ph-bu-promo__eyebrow{font-size:.62rem;letter-spacing:.07em}
    .ph-bu-promo--sticky h2{font-size:1.65rem;margin-right:18px}
    .ph-bu-promo--sticky p{font-size:.82rem;line-height:1.55}
    .ph-bu-promo--sticky .ph-bu-promo__button{width:100%;justify-content:center}
    .ph-bu-promo--sticky .ph-bu-promo__note{font-size:.7rem}
    @media(max-width:1450px) and (min-width:901px){.ph-bu-promo--sticky{right:12px;width:250px;padding:18px 16px}.ph-bu-promo--sticky h2{font-size:1.45rem}.ph-bu-promo--sticky p{font-size:.76rem}}
    @media(max-width:900px){.ph-bu-promo--sticky{position:relative;top:auto;right:auto;width:min(820px,calc(100% - 32px));margin:22px auto;padding:22px}.ph-bu-promo{padding:24px 22px}}
    @media(max-width:600px){.ph-bu-promo{width:calc(100% - 28px);margin:24px auto;padding:22px 18px;border-radius:18px}.ph-bu-promo__eyebrow{font-size:.62rem}.ph-bu-promo h2{font-size:1.7rem}.ph-bu-promo p{font-size:.86rem}.ph-bu-promo__dismiss{top:9px;right:9px}}
    @media(prefers-reduced-motion:reduce){.ph-bu-promo__button{transition:none}}
  `;
  document.head.appendChild(style);

  promo.querySelector('.ph-bu-promo__dismiss').addEventListener('click', () => promo.remove());

  const insertPromo = () => {
    const main = document.querySelector('main');
    if (isBlog) {
      document.body.appendChild(promo);
      return;
    }
    if (main) {
      const hero = main.querySelector(':scope > .ph-hero, :scope > .hero, :scope > section, .ph-hero, .hero');
      if (hero && hero.parentNode) {
        hero.insertAdjacentElement('afterend', promo);
      } else if (main.firstElementChild) {
        main.firstElementChild.insertAdjacentElement('afterend', promo);
      } else {
        main.appendChild(promo);
      }
    } else {
      const header = document.querySelector('header');
      (header || document.body).insertAdjacentElement('afterend', promo);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', insertPromo, { once: true });
  } else {
    insertPromo();
  }
})();