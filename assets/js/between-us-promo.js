(() => {
  if (document.getElementById('ph-between-us-promo')) return;

  const path = window.location.pathname.replace(/\/+$/, '').replace(/\.html$/, '') || '/';
  if (path.startsWith('/between-us') || path.startsWith('/pause')) return;

  // Only show this campaign on relationship articles where the app is a useful next step.
  // Each article gets a feature-led message that matches the reader's immediate concern.
  const campaigns = {
    '/resources/why-couples-have-the-same-arguments': {
      eyebrow: 'FOR THE COUPLES WHO KEEP HAVING THE SAME FIGHT',
      title: 'Same argument, different day? Try a better way to repair it.',
      lead: 'Between Us gives both partners a private space to share what happened. Ashwini AI then reflects each side fairly, helps you find words to restart the conversation and suggests one small repair step you can take together.',
      feature: 'FEATURED: Fair, blame-free help after a fight'
    },
    '/resources/how-to-handle-in-law-conflicts-in-marriage': {
      eyebrow: 'WHEN FAMILY EXPECTATIONS AFFECT YOUR MARRIAGE',
      title: 'Get on the same team before the next family conversation.',
      lead: 'Use Between Us to prepare for difficult conversations about in-laws, boundaries and family expectations. Work through big decisions together and find a fair way forward without making your partner feel caught in the middle.',
      feature: 'FEATURED: Family conversation tools'
    },
    '/resources/how-to-deal-with-difficult-mother-in-law': {
      eyebrow: 'YOUR MARRIAGE IS A PARTNERSHIP',
      title: 'Talk about family boundaries without turning on each other.',
      lead: 'Between Us helps you and your partner understand both perspectives and prepare for sensitive family conversations, so you can approach the issue as a team.',
      feature: 'FEATURED: Tools for family conversations and boundaries'
    },
    '/resources/couples-therapy-dual-career-couples': {
      eyebrow: 'FOR COUPLES WITH FULL CALENDARS',
      title: 'Make a little room for each other, even on the busiest weeks.',
      lead: 'Between Us gives you a simple daily check-in, a question to answer together and a surprise date idea every week, helping connection become part of your routine rather than another task on your list.',
      feature: 'FEATURED: Daily check-ins and a weekly surprise date'
    },
    '/resources/when-to-consider-marriage-counselling': {
      eyebrow: 'A SMALL FIRST STEP FOR YOUR RELATIONSHIP',
      title: 'Not sure you are ready for counselling? Start by talking.',
      lead: 'Between Us helps you check in with each other, reflect on what is changing in your relationship and have more thoughtful conversations. If you need professional support, you can book a session with Ashwini Rao.',
      feature: 'FEATURED: Daily check-ins and shared reflection'
    },
    '/resources/couple-therapy-guide-india': {
      eyebrow: 'MADE WITH INDIAN COUPLES IN MIND',
      title: 'Work through real relationship questions, together.',
      lead: 'Between Us understands the everyday realities couples navigate, from communication and family expectations to major decisions. Both partners can share their perspective before Ashwini AI helps you find common ground.',
      feature: 'FEATURED: A shared conversation that considers both sides'
    },
    '/resources/what-is-couple-therapy': {
      eyebrow: 'BETTER CONVERSATIONS CAN START AT HOME',
      title: 'Try a shared space where both of you get heard.',
      lead: 'Between Us is built for two partners, not just one person asking an AI for advice. Share daily check-ins, talk through a disagreement fairly and build a shared memory of your relationship.',
      feature: 'FEATURED: A shared AI conversation that hears both partners'
    },
    '/resources/how-to-save-marriage-with-therapy': {
      eyebrow: 'SMALL MOMENTS CAN HELP YOU RECONNECT',
      title: 'Keep working on your relationship between the big conversations.',
      lead: 'Between Us helps you repair after disagreements, build daily connection and make time for each other with weekly surprise dates and small love-language challenges.',
      feature: 'FEATURED: Fight repair, daily rituals and weekly love challenges'
    },
    '/resources/can-a-marriage-recover-after-infidelity': {
      eyebrow: 'WHEN TRUST HAS BEEN SHAKEN',
      title: 'Make space for honest conversations, at a pace that feels safe.',
      lead: 'Between Us offers private reflection, shared conversations and guided decision tools to help couples understand where they stand. It is a companion for everyday conversations, not a substitute for professional support after infidelity.',
      feature: 'FEATURED: Private reflection and big-decision guides'
    },
    '/resources/couple-crisis-therapy': {
      eyebrow: 'AFTER THE IMMEDIATE CONFLICT',
      title: 'Keep the conversation going when things feel calmer.',
      lead: 'Between Us can help couples reflect on both perspectives, find a fair way to reopen a conversation and agree on a small next step. It is not crisis or emergency support, and does not replace working with a qualified professional.',
      feature: 'FEATURED: Blame-free fight repair and next-step prompts'
    },
    '/resources/indian-couple-therapy': {
      eyebrow: 'RELATIONSHIPS DO NOT HAPPEN IN ISOLATION',
      title: 'Navigate family expectations without losing sight of each other.',
      lead: 'Between Us includes tools for family conversations and big decisions, alongside daily check-ins and shared reflections, with the realities of Indian relationships in mind.',
      feature: 'FEATURED: Family conversation tools and decision guides'
    },
    '/resources/marriage-counselling': {
      eyebrow: 'GET COMFORTABLE TALKING BEFORE YOUR FIRST SESSION',
      title: 'Start understanding each other, one conversation at a time.',
      lead: 'Between Us gives you daily check-ins, a shared conversation with Ashwini AI and tools to work through disagreements and decisions. When you are ready for professional counselling, you can connect with Ashwini Rao.',
      feature: 'FEATURED: Daily check-ins and a shared conversation'
    }
  };

  const campaign = campaigns[path];
  if (!campaign) return;

  const promo = document.createElement('section');
  promo.id = 'ph-between-us-promo';
  promo.className = 'ph-bu-promo';
  promo.setAttribute('aria-label', 'Between Us AI marriage companion');
  promo.innerHTML = `
    <div class="ph-bu-promo__eyebrow">✦ ${campaign.eyebrow}</div>
    <h2>${campaign.title}</h2>
    <p class="ph-bu-promo__lead">${campaign.lead}</p>
    <p class="ph-bu-promo__feature">${campaign.feature}</p>
    <div class="ph-bu-promo__features" aria-label="Other Between Us features">
      <span>Daily check-ins</span>
      <span>Shared AI conversations</span>
      <span>Help after a fight</span>
      <span>Family conversation tools</span>
      <span>Big decision guides</span>
      <span>Surprise weekly dates</span>
      <span>Love-language challenges</span>
      <span>A growing memory of your relationship</span>
    </div>
    <a class="ph-bu-promo__button" href="https://pureharmony.in/between-us/">Start free, together <span aria-hidden="true">→</span></a>
    <p class="ph-bu-promo__note">Free during beta. Created by Pure Harmony and guided by Ashwini Rao, Founder of Pure Harmony and practising couple therapist. Between Us is a relationship companion, not a replacement for therapy.</p>
    <button class="ph-bu-promo__dismiss" type="button" aria-label="Dismiss Between Us promotion">×</button>
  `;

  const style = document.createElement('style');
  style.id = 'ph-between-us-promo-styles';
  style.textContent = `
    .ph-bu-promo{position:relative;isolation:isolate;box-sizing:border-box;width:min(1100px,calc(100% - 40px));margin:22px auto 30px;padding:25px 30px;border:1px solid rgba(189,172,207,.62);border-radius:20px;background:linear-gradient(115deg,#fbf7ff 0%,#f1faff 58%,#fff9e9 100%);box-shadow:0 12px 32px rgba(31,41,55,.065);color:#202536;font-family:inherit}
    .ph-bu-promo *{box-sizing:border-box}
    .ph-bu-promo__eyebrow{margin:0 36px 8px 0;color:#65547b;font-size:.68rem;font-weight:800;letter-spacing:.085em;line-height:1.5}
    .ph-bu-promo h2{margin:0 34px 9px 0;color:#202536;font-family:"Instrument Serif",Georgia,serif;font-size:clamp(1.55rem,2.8vw,2.05rem);font-weight:400;line-height:1.12}
    .ph-bu-promo p{max-width:900px;margin:0 0 10px;color:#4b5563;font-size:.9rem;line-height:1.6}
    .ph-bu-promo .ph-bu-promo__feature{margin:0 0 10px;color:#443653;font-size:.82rem;font-weight:800}
    .ph-bu-promo__features{display:flex;flex-wrap:wrap;gap:7px;margin:0 0 17px}
    .ph-bu-promo__features span{display:inline-flex;align-items:center;padding:5px 9px;border:1px solid rgba(101,84,123,.15);border-radius:999px;background:rgba(255,255,255,.72);color:#4b4654;font-size:.72rem;font-weight:600;line-height:1.35}
    .ph-bu-promo__button{display:inline-flex;align-items:center;gap:10px;padding:10px 18px;border-radius:999px;background:#202536;color:#fff!important;font-size:.86rem;font-weight:700;text-decoration:none!important;box-shadow:0 7px 18px rgba(32,37,54,.14);transition:transform .18s ease,box-shadow .18s ease}
    .ph-bu-promo__button:hover{transform:translateY(-2px);box-shadow:0 10px 22px rgba(32,37,54,.19)}
    .ph-bu-promo .ph-bu-promo__note{margin:10px 0 0;color:#6b6475;font-size:.72rem;line-height:1.5}
    .ph-bu-promo__dismiss{position:absolute;top:10px;right:12px;width:28px;height:28px;border:0;border-radius:50%;background:rgba(255,255,255,.75);color:#5b5564;font-size:20px;line-height:1;cursor:pointer}
    .ph-bu-promo__dismiss:hover{background:#fff}
    @media(max-width:760px){.ph-bu-promo{width:calc(100% - 28px);margin:18px auto 24px;padding:21px 18px;border-radius:17px}.ph-bu-promo__eyebrow{font-size:.61rem}.ph-bu-promo h2{font-size:1.65rem}.ph-bu-promo p{font-size:.84rem}.ph-bu-promo__features{gap:6px}.ph-bu-promo__features span{font-size:.68rem;padding:5px 8px}}
    @media(prefers-reduced-motion:reduce){.ph-bu-promo__button{transition:none}}
  `;
  document.head.appendChild(style);

  promo.querySelector('.ph-bu-promo__dismiss').addEventListener('click', () => promo.remove());

  const insertPromo = () => {
    const main = document.querySelector('main');
    const article = document.querySelector('main article, main .article, main .blog-content, main .post-content');
    const heading = (article || main || document).querySelector('h1');
    if (heading) {
      heading.insertAdjacentElement('afterend', promo);
    } else if (main) {
      main.insertAdjacentElement('afterbegin', promo);
    } else {
      document.body.appendChild(promo);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', insertPromo, { once: true });
  } else {
    insertPromo();
  }
})();