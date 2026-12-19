// Иллюстрация обмена календарями. Все даты, события и подтверждения демонстрационные.
(() => {
  const scene = document.querySelector('.voyage');
  const stage = scene.querySelector('.sky-stage');
  const control = scene.querySelector('.flight-control');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const channels = [
    {
      name: 'Яндекс<small>Путешествия</small>', x: 642, y: 250, from: 2, to: 5,
      line: 'M715 303 C715 354 664 316 627 316 L599 316',
      fill: '#ffe19a', text: '#774409', ink: '#e7a428',
      symbol: '<circle cx="18" cy="18" r="18" fill="#fa432b"/><path fill="white" d="M22 29h4V6h-6q-10 0-10 8 0 4 5 8l-5 7h5l5-8q-6-4-6-7 0-5 7-5h1Z"/>',
    }, {
      name: 'Авито', x: 2, y: 269, from: 6, to: 9,
      line: 'M80 328 C80 376 150 365 201 365',
      fill: '#a8e5c5', text: '#0c563d', ink: '#20a476',
      symbol: '<circle fill="#9655f2" cx="8" cy="11" r="6.5"/><circle fill="#04c65a" cx="26" cy="10" r="9.5"/><circle fill="#00a9f8" cx="11" cy="26" r="9.5"/><circle fill="#fa465a" cx="27" cy="27" r="6"/>',
    }, {
      name: 'Островок', x: 642, y: 437, from: 16, to: 19,
      line: 'M718 448 C718 391 652 414 599 414',
      fill: '#bbdef8', text: '#144e79', ink: '#508fda',
      symbol: '<circle cx="18" cy="18" r="14" stroke="#2467dc" stroke-width="7"/><path d="M3 19q7-8 15 0t15 0" stroke="#2467dc" stroke-width="3.2"/>',
    }, {
      name: 'Суточно.ру', x: 0, y: 487, from: 20, to: 22,
      line: 'M80 498 C80 455 154 463 201 463',
      fill: '#ffc8b2', text: '#823725', ink: '#e97b55',
      symbol: '<rect width="36" height="36" rx="11" fill="#ee573d"/><path d="M9 17l9-7 9 7v9H9Z" stroke="white" stroke-width="2.8"/><path d="M16 26v-6h4v6" stroke="white" stroke-width="2"/>',
    },
  ];
  const dayColumn = day => (day + 1) % 7 + 1;
  const dayRow = day => Math.floor((day + 1) / 7) + 2;
  const clouds = [[12,143,242], [484,125,315], [573,506,203], [78,480,252], [349,26,106]];
  const sparks = [[128,130,14],[71,222,8],[692,198,11],[739,350,16],[141,409,10],[165,589,14],[611,588,8],[365,86,10]];
  const tick = '<svg viewBox="0 0 20 20" class="tick"><path d="m3 10 5 5 9-10"/></svg>';
  const returnPath = 'M12 418 C-17 172 272 173 182 86 C115 21 11 204 244 151 C391 94 517 135 653 85';
  stage.innerHTML = `
    <div class="sun"></div>
    ${clouds.map(([x,y,w]) => `<div class="cloud" style="left:${x}px;top:${y}px;width:${w}px"></div>`).join('')}
    <svg class="routes" viewBox="0 0 800 680">
      <path id="takeoff" d="M40 524 C305 138 637 398 1130 15" stroke="#fff" stroke-width="5" pathLength="1"/>
      <defs>
        <path id="flyby" d="${returnPath}" pathLength="1"/>
        <mask id="flight-wake">
          <use href="#flyby" class="wake" stroke="white" stroke-width="9"/>
        </mask>
      </defs>
      <path d="${returnPath}" mask="url(#flight-wake)" stroke="#ac7e3c" stroke-width="2.6" stroke-dasharray="7 10"/>
      <g class="glints">${Array.from({length:18},(_,i)=>`<path fill="${i%2?'#ffcf65':'#fff'}" d="M0-11Q1-1 8 0Q1 1 0 11Q-1 1-8 0Q-1-1 0-11"/>`).join('')}</g>
      ${sparks.map(([x,y,r])=>`<g transform="translate(${x} ${y}) scale(${r})"><path class="spark" fill="#d6a046" d="M0-1Q.1-.1 1 0Q.1.1 0 1Q-.1.1-1 0Q-.1-.1 0-1"/></g>`).join('')}
    </svg>
    <div class="flight-sheet">
      <div class="flight-month">Июль<small>2026</small></div>
      ${[61,117,307,363].map(x=>`<i class="flight-ring" style="left:${x}px"></i>`).join('')}
      <div class="flight-grid">
        ${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map((w,i)=>`<span class="weekday ${i>4?'off':''}">${w}</span>`).join('')}
        ${channels.map(c=>`<i class="stay" style="--fill:${c.fill};grid-column:${dayColumn(c.from)}/span ${c.to-c.from+1};grid-row:${dayRow(c.from)};transform-origin:${c.x>400?'right':'left'}"></i>`).join('')}
        ${Array.from({length:31},(_,i)=>`<span class="day ${dayColumn(i+1)>5?'off':''}" style="grid-column:${dayColumn(i+1)};grid-row:${dayRow(i+1)}">${i+1}</span>`).join('')}
      </div>
    </div>
    <svg class="routes" viewBox="0 0 800 680">
      ${channels.map(c=>`<g class="link">
        <path d="${c.line}" stroke="${c.ink}" stroke-width="3" stroke-dasharray="4 7"/>
        <circle class="signal" r="8" fill="${c.ink}" stroke="white" stroke-width="3"/>
      </g>`).join('')}
    </svg>
    ${channels.map(c=>`<div class="flight-node" style="left:${c.x}px;top:${c.y}px">
      <svg class="symbol" viewBox="0 0 36 36">${c.symbol}</svg><div>${c.name}</div><div class="done">${tick}</div>
    </div>`).join('')}
    <div class="flight-status"><svg viewBox="0 0 24 24"><path d="M3 11a9 9 0 0 1 16-5l2 3m0-6v6h-6M21 13a9 9 0 0 1-16 5l-2-3m0 6v-6h6"/></svg><span></span></div>
    <div class="airliner"></div>`;
  const get = selector => stage.querySelector(selector);
  const list = selector => [...stage.querySelectorAll(selector)];
  const sheet = get('.flight-sheet');
  const jet = get('.airliner');
  const sun = get('.sun');
  const wake = get('.wake');
  const glintGroup = get('.glints');
  const glints = list('.glints path');
  const status = get('.flight-status');
  const caption = get('.flight-status span');
  const rotor = get('.flight-status svg');
  const dates = list('.day');
  const stars = list('.spark');
  const sky = list('.cloud');
  const takeoff = get('#takeoff');
  const flyby = get('#flyby');
  const takeoffLength = takeoff.getTotalLength();
  const returnLength = flyby.getTotalLength();
  channels.forEach((c,i) => {
    c.bar = list('.stay')[i];
    c.node = list('.flight-node')[i];
    c.done = c.node.querySelector('.done');
    c.link = list('.link')[i];
    c.path = c.link.querySelector('path');
    c.length = c.path.getTotalLength();
    c.pulse = c.link.querySelector('circle');
    for (let day=c.from; day<=c.to; day++) dates[day-1].style.setProperty('--text', c.text);
  });
  // Все фазы идут по одной шкале. При паузе и уходе со страницы время останавливается.
  const duration = 9.6;
  const progress = (t,start,len) => Math.min(1,Math.max(0,(t-start)/len));
  const ease = p => 1 - (1-p)**3;
  const slowToStop = p => p+p*p*(1-p);
  const pop = p => 1 + 2.5*(p-1)**3 + 1.5*(p-1)**2;
  const move = (el, transform, opacity=1) => {
    el.style.transform = transform;
    el.style.opacity = opacity;
  };
  // В атласе 25 ракурсов модели с шагом крена в два градуса.
  function fly(path, u, width, bank, opacity) {
    const dist = u * (path === flyby ? returnLength : takeoffLength);
    const pos = path.getPointAtLength(dist);
    const prev = path.getPointAtLength(Math.max(0,dist-3));
    const next = path.getPointAtLength(dist+3);
    const angle = Math.atan2(next.y-prev.y,next.x-prev.x)*180/Math.PI - 11;
    const frame = Math.round((bank+28)/2);
    jet.style.backgroundPosition = `${frame%5*25}% ${Math.floor(frame/5)*25}%`;
    move(jet,`translate3d(${pos.x}px,${pos.y}px,0) rotate(${angle}deg) scale(${width/480})`,opacity);
  }
  function draw(t) {
    const first = progress(t,0,2.25);
    const last = progress(t,6.6,2.98);
    const rise = progress(t,1.16,1.36);
    const turn = pop(rise);
    move(sheet,`perspective(1100px) translateY(${(1-turn)*205}px) rotateX(${(1-turn)*56}deg) rotateZ(${(turn-1)*14}deg) scale(${.36+turn*.64})`,progress(rise,0,.33));
    move(sun,`scale(${.63+.37*ease(progress(t,0,2.2))})`);
    sky.forEach((el,i) => {
      const side = i%2 ? 1 : -1;
      const drift = 90*(1-ease(progress(t,0,2.7))) + 12*Math.sin(i+t*.75);
      move(el,`translate(${side*drift}px,${Math.sin(i+t*1.4)*6}px) scaleX(${side})`);
    });
    stars.forEach((el,i) => {
      const flicker = Math.sin(t*3+i*1.8);
      move(el,`rotate(${t*32}deg) scale(${.83+.29*flicker})`,.8+.19*flicker);
    });
    const distance = last < .58 ? last : .58+.42*slowToStop((last-.58)/.42);
    wake.style.strokeDasharray = distance+' 1';
    glintGroup.style.display = t < 2.65 ? '' : 'none';
    if (t < 2.65) {
      glints.forEach((el,i)=>{
        const p=progress(t,.26+i*.083,.84);
        const pos=takeoff.getPointAtLength((i+1)/26*takeoffLength);
        move(el,`translate(${pos.x-28*p}px,${pos.y+Math.sin(i*7.5)*p*85}px) rotate(${i*41+p*90}deg) scale(${Math.sin(Math.PI*p)})`, 1-p);
      });
    }
    takeoff.style.strokeDasharray = `${first**1.35} 1`;
    takeoff.style.opacity = .84*(1-progress(t,1.4,.72));
    if (first < 1) {
      fly(takeoff, first**1.35, 160+540*Math.sin(first*1.99), -4+21*Math.sin(first*6), 1-progress(first,.89,.11));
    } else if (last>0) {
      fly(flyby, distance, 76+200*ease(progress(last,.52,.48)), -7+16*Math.cos(last*6.28), progress(last,0,.1));
    } else jet.style.opacity=0;
    if (t<3 || dates[30].style.opacity!=='1') {
      dates.forEach((el,i)=>{
        const p=progress(t,1.62+.026*i,.36);
        move(el,`translateY(${(1-ease(p))*18}px) scale(${.55+.45*pop(p)})`,p);
      });
    }
    channels.forEach((c,i) => {
      const start = 2.48+i*.96;
      const enter = progress(t,start,.52);
      const inbound = progress(t,start+.32,.45);
      const outbound = progress(t,6.72+i*.13,.58);
      const filled = progress(t,start+.73,.6);
      const done = progress(t,7.23+i*.13,.41);
      move(c.node,`translateY(${20*(1-enter)}px) scale(${pop(enter)})`, enter);
      move(c.done,`scale(${pop(done)})`,done);
      move(c.bar,`scaleX(${ease(filled)})`);
      c.link.style.opacity = enter;
      const pos = c.path.getPointAtLength(c.length*(inbound-outbound));
      const glow = Math.sin(Math.PI*(inbound-outbound));
      move(c.pulse,`translate(${pos.x}px,${pos.y}px) scale(${glow*1.35})`,Math.min(1,glow*4));
      for (let day=c.from; day<=c.to; day++) {
        const step = c.x>400 ? c.to-day : day-c.from;
        const p = progress(filled,.12*step,.5);
        const el = dates[day-1];
        el.classList.toggle('reserved',p>0);
        if (t>=start+.73) el.style.transform = `scale(${1+.22*Math.sin(p*Math.PI)})`;
      }
    });
    const msg = t<2.6 ? 'Собираем брони' : t<6.6 ? 'Заполняем календарь' : t<7.95 ? 'Обновляем площадки' : 'Даты синхронизированы';
    if (msg!==caption.textContent) caption.textContent=msg;
    move(status,`translateY(${11*(1-progress(t,2,.55))}px)`,progress(t,2,.55));
    rotor.style.transform = `rotate(${Math.min(t,8)*180}deg)`;
  }
  let elapsed = reduced.matches ? duration : 0;
  let paused = false, visible = false, request = 0, previous = null;
  function button() {
    const end = elapsed>=duration;
    const label = end ? 'Повторить анимацию' : paused ? 'Продолжить анимацию' : 'Приостановить анимацию';
    control.title = label;
    control.setAttribute('aria-label',label);
    control.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
      (end ? 'M3 4v6h6M3 10a9 9 0 1 1 2 8' : paused ? 'M6 3l14 9-14 9Z' : 'M8 4v16M16 4v16') + '"/></svg>';
  }
  function tickFrame(now) {
    if (previous!==null) elapsed=Math.min(duration,elapsed+(now-previous)/1000);
    previous=now;
    draw(elapsed);
    if (elapsed<duration) request=requestAnimationFrame(tickFrame);
    else button();
  }
  function update() {
    window.cancelAnimationFrame(request);
    previous=null;
    button();
    if (!paused && visible && !document.hidden && elapsed<duration) request=requestAnimationFrame(tickFrame);
  }
  control.addEventListener('click',()=>{
    if (elapsed>=duration) { elapsed=0; paused=false; }
    else paused=!paused;
    update();
  });
  document.addEventListener('visibilitychange',update);
  reduced.addEventListener('change',()=>{
    if (reduced.matches) { elapsed=duration; draw(elapsed); update(); }
  });
  // На медленном соединении ждём декодирования спрайта до запуска пролёта.
  const sprite = new Image();
  sprite.src='/static/landing/airliner.webp';
  const resize = () => stage.style.transform = 'scale('+scene.getBoundingClientRect().width/800+')';
  new ResizeObserver(resize).observe(scene);
  resize();
  draw(elapsed);
  stage.style.visibility='visible';
  control.hidden=false;
  const observer = new IntersectionObserver(([entry])=>{
    visible=entry.intersectionRatio>=.15;
    update();
  },{threshold:.15});
  sprite.decode().catch(()=>{ jet.hidden=true; }).finally(()=>observer.observe(scene));
})();
