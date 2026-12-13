(() => {
  const find = selector => document.querySelector(selector);
  const lines = [...document.querySelectorAll('#lines button')];
  const frames = lines.map(button => document.getElementById(button.getAttribute('aria-controls')));
  const starts = [];
  let length = 0;
  for (const frame of frames) {
    starts.push(length);
    length += Number(frame.dataset.seconds);
  }
  const play = find('#play');
  const timeline = find('#timeline');
  const compare = find('#compare-toggle');
  const wipe = find('#wipe');
  const slider = find('#reveal');
  let seconds = 0;
  let playing = false;
  let started = 0;
  let timer;
  let current = -1;
  timeline.max = length;
  find('#dry').src = frames[0].querySelector('img').src;
  find('#wet').src = frames[1].querySelector('img').src;

  function show(at) {
    seconds = Math.min(length, at);
    timeline.value = seconds;
    find('#time').textContent = '0:' + String(Math.floor(seconds)).padStart(2, '0');
    const index = starts.findLastIndex(start => start <= seconds);
    if (index === current) return;
    current = index;
    lines.forEach((line, i) => {
      line.setAttribute('aria-pressed', String(index === i));
      frames[i].hidden = index !== i;
    });
    find('#shot').textContent = 'Scene 0' + (index + 1) + ' / 0' + frames.length;
  }

  function playState(active) {
    playing = active;
    play.querySelector('span').textContent = playing ? 'Pause' : seconds >= length ? 'Replay' : 'Play';
    play.querySelector('path').setAttribute('d', playing ? 'M3 1H7V15H3ZM10 1H14V15H10Z' : 'M3 1L15 8L3 15Z');
    if (!playing) clearInterval(timer);
  }

  function compareMode(active) {
    wipe.hidden = !active;
    find('#frames').hidden = active;
    compare.setAttribute('aria-pressed', String(active));
    compare.querySelector('span').textContent = active ? 'Back to script' : 'Compare skies';
    if (active) {
      playState(false);
      find('#shot').textContent = 'Before / after';
      lines.forEach(line => line.setAttribute('aria-pressed', 'false'));
      current = -1;
    } else show(seconds);
  }

  play.addEventListener('click', () => {
    if (playing) return playState(false);
    if (!wipe.hidden) compareMode(false);
    if (seconds >= length) show(0);
    started = performance.now() - seconds * 1000;
    playState(true);
    timer = setInterval(() => {
      show((performance.now() - started) / 1000);
      if (seconds >= length) playState(false);
    }, 80);
  });
  lines.forEach((line, index) => {
    line.addEventListener('click', () => {
      if (!wipe.hidden) compareMode(false);
      show(starts[index]);
      playState(false);
      if (matchMedia('(max-width: 810px)').matches && find('.stage').getBoundingClientRect().top < 0) {
        find('.stage').scrollIntoView({ block: 'start' });
      }
    });
    line.addEventListener('keydown', event => {
      const direction = {ArrowRight:1, ArrowDown:1, ArrowLeft:-1, ArrowUp:-1}[event.key];
      if (!direction) return;
      event.preventDefault();
      const next = lines[(index + direction + lines.length) % lines.length];
      next.focus();
      next.click();
    });
  });
  compare.addEventListener('click', () => compareMode(wipe.hidden));
  slider.addEventListener('input', () => {
    find('.photos').style.setProperty('--cut', slider.value + '%');
    slider.setAttribute('aria-valuetext', slider.value + '% sunny, ' + (100 - slider.value) + '% after rain');
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) playState(false); });
  show(0);
})();
