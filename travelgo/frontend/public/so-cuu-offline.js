/* Chỉ hiển thị nội dung từ các thẻ JSON có sẵn. */
(() => {
  const lang = document.getElementById('lang'), cards = document.getElementById('cards');
  const card = document.getElementById('card'), error = document.getElementById('error');
  const coords = document.getElementById('coords');
  const labels = { vi: ['Dấu hiệu', 'Các bước', 'Không làm', 'Khi nào gọi 115', 'Nguồn'], en: ['Signs', 'Steps', 'Do not', 'When to call 115', 'Sources'], ko: ['증상', '단계', '하지 말 것', '115에 전화할 때', '출처'], zh: ['症状', '步骤', '不要做', '何时拨打 115', '来源'], ja: ['症状', '手順', 'してはいけないこと', '115に電話する時', '出典'] };
  async function json(path) { const res = await fetch(path); if (!res.ok) throw new Error('unavailable'); return res.json(); }
  function line(parent, tag, value) { const el = document.createElement(tag); el.textContent = value; parent.appendChild(el); }
  function list(parent, values) { if (!Array.isArray(values) || !values.length) return; const ul = document.createElement('ul'); values.forEach(value => line(ul, 'li', value)); parent.appendChild(ul); }
  async function load() {
    const selected = lang.value;
    document.documentElement.lang = selected;
    window.speechSynthesis?.cancel();
    card.replaceChildren(); cards.replaceChildren(); error.textContent = '';
    try {
      const entries = await json(`/so-cuu/${selected}/index.json`);
      if (lang.value !== selected) return;
      entries.forEach(entry => {
        if (!/^[a-z0-9_]+$/.test(entry.ma)) return;
        const button = document.createElement('button'); button.type = 'button'; button.textContent = entry.ten;
        button.addEventListener('click', async () => {
          try {
            const data = await json(`/so-cuu/${selected}/${entry.ma}.json`);
            if (lang.value !== selected) return;
            const names = labels[selected];
            card.replaceChildren(); line(card, 'h3', data.ten);
            for (const [name, items] of [[names[0], data.dau_hieu], [names[1], data.cac_buoc || data.buoc], [names[2], data.khong_lam]]) {
              if (Array.isArray(items) && items.length) { line(card, 'h4', name); list(card, items); }
            }
            if (data.khi_nao_goi_115) { line(card, 'h4', names[3]); line(card, 'p', data.khi_nao_goi_115); }
            if (data.nguon?.length) { line(card, 'h4', names[4]); list(card, data.nguon); }
            window.speechSynthesis?.cancel();
            if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
              const read = document.createElement('button');
              const [locale, play, stop] = {
                vi: ['vi-VN', 'Đọc to', 'Dừng đọc'], en: ['en-US', 'Read aloud', 'Stop'],
                ko: ['ko-KR', '읽어 주기', '중지'], zh: ['zh-CN', '朗读', '停止'], ja: ['ja-JP', '読み上げ', '停止']
              }[selected];
              read.textContent = play;
              read.onclick = () => {
                speechSynthesis.cancel();
                if (read.textContent === stop) { read.textContent = play; return; }
                const voice = speechSynthesis.getVoices().find(v => v.localService && v.lang.split('-')[0] === selected);
                if (!voice) { error.textContent = 'Chưa có giọng ngoại tuyến / Offline voice unavailable'; return; }
                const message = new SpeechSynthesisUtterance([data.ten, names[1], ...(data.cac_buoc || data.buoc || []),
                  ...(data.khong_lam?.length ? [names[2], ...data.khong_lam] : []),
                  ...(data.khi_nao_goi_115 ? [names[3], data.khi_nao_goi_115] : [])].join('. '));
                message.lang = locale; message.voice = voice;
                message.onend = message.onerror = () => { read.textContent = play; };
                error.textContent = ''; read.textContent = stop; speechSynthesis.speak(message);
              };
              card.insertBefore(read, card.children[1]);
            }
            card.scrollIntoView();
          } catch { error.textContent = 'Không tải được thẻ / Card unavailable'; }
        }); cards.appendChild(button);
      });
    } catch { error.textContent = 'Không tải được thẻ / Cards unavailable'; }
  }
  function locate() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(p => { coords.textContent = `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`; }, () => { coords.textContent = 'Chưa lấy được vị trí / Location unavailable'; }, { enableHighAccuracy: true, timeout: 15000 });
  }
  document.getElementById('locate').addEventListener('click', locate);
  lang.addEventListener('change', load); void load(); locate();
})();
