const root = document.documentElement
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const $$ = s => [...document.querySelectorAll(s)]
let paused = calm.matches

/* Theme */
const themeBtn = document.querySelector('.theme-btn')
function applyTheme(theme) {
  root.dataset.theme = theme
  try { localStorage.setItem('theme', theme) } catch (e) {}
  themeBtn.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`)
  drawSky()
}
themeBtn.addEventListener('click', () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark'
  const r = themeBtn.getBoundingClientRect()
  root.style.setProperty('--x', r.left + r.width / 2 + 'px')
  root.style.setProperty('--y', r.top + r.height / 2 + 'px')
  if (document.startViewTransition && !calm.matches) document.startViewTransition(() => applyTheme(next))
  else applyTheme(next)
})

/* Menu on small screens */
const menu = document.getElementById('menu')
const menuBtn = document.querySelector('.menu-btn')
function setMenu(open) { menu.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open) }
menuBtn.addEventListener('click', () => setMenu(!menu.classList.contains('open')))
menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false) })
addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false) })

/* Sky: drifting stars in dark mode, drifting clouds in light mode. Both follow the scroll and the pointer a little. */
const sky = document.getElementById('sky')
const ctx = sky.getContext('2d')
let stars = [], clouds = [], sw = 0, sh = 0, px = 0, py = 0, tx = 0, ty = 0
let comet = null, nextComet = 4000
function paintCloud() {
  // Drawn once from soft puffs, then reused every frame.
  const c = document.createElement('canvas')
  c.width = 520; c.height = 240
  const g = c.getContext('2d')
  for (let i = 0; i < 26; i++) {
    const k = Math.random() * 2 - 1
    const r = (1 - Math.abs(k) * .65) * (44 + Math.random() * 38)
    const x = 260 + k * 185, y = 150 - (1 - k * k) * Math.random() * 62
    const p = g.createRadialGradient(x, y, 0, x, y, r)
    p.addColorStop(0, 'rgba(255,255,255,.62)'); p.addColorStop(.55, 'rgba(255,255,255,.28)'); p.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = p
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  return c
}
const cloudArt = [paintCloud(), paintCloud(), paintCloud()]
const wrap = (v, size) => ((v % size) + size) % size
function sizeSky() {
  const dpr = Math.min(devicePixelRatio || 1, 2)
  sw = innerWidth; sh = innerHeight
  sky.width = sw * dpr; sky.height = sh * dpr
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  stars = Array.from({ length: Math.min(170, Math.round(sw * sh / 8200)) }, () => {
    const z = Math.random() ** 2
    return { x: Math.random() * sw, y: Math.random() * sh, z: .15 + z * .85, r: .5 + z * 1.2, t: Math.random() * 7, violet: Math.random() < .3 }
  })
  const n = sw < 700 ? 5 : 8
  clouds = Array.from({ length: n }, (_, i) => {
    const z = .3 + .7 * ((i * 3) % n) / n
    return { x: (i + Math.random() * .6) / n * (sw + 600), y: ((i * 5) % n + Math.random() * .5) / n * (sh + 260), z, w: (sw < 700 ? 260 : 400) * (.55 + z * .75), art: cloudArt[i % 3] }
  })
  drawSky()
}
function drawSky(now = 0) {
  ctx.clearRect(0, 0, sw, sh)
  if (root.dataset.theme === 'dark') drawStars(now)
  else drawClouds(now)
  ctx.globalAlpha = 1
}
function drawClouds(now) {
  for (const c of clouds) {
    const h = c.w * 240 / 520
    const x = wrap(c.x + now * .006 * c.z - px * c.z * 40, sw + c.w) - c.w
    const y = wrap(c.y - py * c.z * 24 - scrollY * c.z * .14, sh + h) - h
    ctx.globalAlpha = .5 + c.z * .45
    ctx.drawImage(c.art, x, y, c.w, h)
  }
}
function drawStars(now) {
  for (const s of stars) {
    const x = wrap(s.x - px * s.z * 26, sw)
    const y = wrap(s.y - py * s.z * 26 - scrollY * s.z * .16, sh)
    ctx.globalAlpha = (.2 + s.z * .6) * (.65 + .35 * Math.sin(now / 900 + s.t))
    ctx.fillStyle = s.violet ? '#c4adff' : '#ffffff'
    ctx.beginPath(); ctx.arc(x, y, s.r, 0, 7); ctx.fill()
  }
  if (comet) {
    const k = comet.age / 900
    const x = comet.x + k * 420, y = comet.y + k * 170
    const g = ctx.createLinearGradient(x, y, x - 130, y - 53)
    g.addColorStop(0, '#fff'); g.addColorStop(1, 'transparent')
    ctx.globalAlpha = Math.sin(Math.min(1, k) * Math.PI) * .8
    ctx.strokeStyle = g; ctx.lineWidth = 1.6
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 130, y - 53); ctx.stroke()
  }
}
addEventListener('pointermove', e => { tx = e.clientX / innerWidth - .5; ty = e.clientY / innerHeight - .5 }, { passive: true })
addEventListener('resize', sizeSky)

/* Orbit: each item circles the portrait on a tilted ring. Drag to spin it. */
const orbit = document.querySelector('.orbit')
const orbitBox = document.querySelector('.orbit-box')
const sats = [...orbit.querySelectorAll('.sat')].map(el => ({ el, ring: +el.dataset.ring, at: el.dataset.at * Math.PI / 180 }))
const ellipses = orbit.querySelectorAll('.rings ellipse')
const motionBtn = document.querySelector('.motion-btn')
let rings = [], turn = 0, spin = 0, speed = 1, held = false, visible = true, drag = null
function measure() {
  const w = orbit.clientWidth, h = orbit.clientHeight
  const reach = Math.min(w / 2 - 38, 285)
  rings = [{ rx: reach * .84, ry: h * .29, tilt: -.42 }, { rx: reach, ry: h * .33, tilt: -.25 }]
  ellipses.forEach((e, i) => {
    const r = rings[i]
    e.setAttribute('cx', w / 2); e.setAttribute('cy', h / 2)
    e.setAttribute('rx', r.rx); e.setAttribute('ry', r.ry)
    e.setAttribute('transform', `rotate(${r.tilt * 180 / Math.PI} ${w / 2} ${h / 2})`)
  })
  place()
}
function place() {
  for (const s of sats) {
    const r = rings[s.ring]
    const a = s.at + turn
    const ex = Math.cos(a) * r.rx, ey = Math.sin(a) * r.ry
    const x = ex * Math.cos(r.tilt) - ey * Math.sin(r.tilt)
    const y = ex * Math.sin(r.tilt) + ey * Math.cos(r.tilt)
    const depth = Math.sin(a) // -1 is behind the portrait, 1 is in front
    s.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(.87 + depth * .13).toFixed(3)})`
    s.el.style.zIndex = Math.round(50 + depth * 40) + (depth >= 0 ? 1 : -1)
  }
}
orbit.addEventListener('pointerdown', e => { if (e.button === 0) drag = { x: e.clientX, start: e.clientX, moved: false } })
addEventListener('pointermove', e => {
  if (!drag) return
  const dx = e.clientX - drag.x
  drag.x = e.clientX
  if (Math.abs(e.clientX - drag.start) > 6) { drag.moved = true; orbit.classList.add('dragging') }
  if (drag.moved) { turn -= dx * .006; spin = -dx * .006; place() }
})
function drop() {
  if (!drag) return
  const moved = drag.moved
  drag = null
  orbit.classList.remove('dragging')
  if (moved) { justDragged = true; setTimeout(() => { justDragged = false }, 50) }
}
let justDragged = false
addEventListener('pointerup', drop)
addEventListener('pointercancel', drop)
orbit.addEventListener('dragstart', e => e.preventDefault())
orbit.addEventListener('click', e => { if (justDragged) e.preventDefault() }, true)
sats.forEach(({ el }) => {
  el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') held = true })
  el.addEventListener('pointerleave', () => { held = false })
  el.addEventListener('focus', () => { held = el.matches(':focus-visible') })
  el.addEventListener('blur', () => { held = false })
})
new IntersectionObserver(([e]) => { visible = e.isIntersecting }).observe(orbit)
new ResizeObserver(measure).observe(orbit)

/* The portrait turns over to the next photo */
const photos = $$('.portrait img')
let shown = 0, sinceTurn = 0
function nextPhoto() {
  const out = photos[shown]
  shown = (shown + 1) % photos.length
  const inn = photos[shown]
  inn.style.transition = 'none'
  inn.classList.remove('gone')
  void inn.offsetWidth
  inn.style.transition = ''
  out.classList.replace('show', 'gone')
  inn.classList.add('show')
}

/* One loop drives everything that moves by itself */
let last = 0
function tick(now) {
  if (paused) return
  const dt = Math.min(now - last, 60)
  last = now
  px += (tx - px) * .04; py += (ty - py) * .04
  nextComet -= dt
  if (nextComet < 0) { comet = { x: Math.random() * sw * .7, y: Math.random() * sh * .4, age: 0 }; nextComet = 9000 + Math.random() * 8000 }
  if (comet && (comet.age += dt) > 900) comet = null
  drawSky(now)
  if (visible) {
    speed += ((held || drag ? 0 : 1) - speed) * .1
    if (!drag) { turn += dt * .00016 * speed + spin; spin *= .94 }
    place()
    if ((sinceTurn += dt) > 5500) { sinceTurn = 0; nextPhoto() }
  }
  requestAnimationFrame(tick)
}
function setPaused(p) {
  paused = p
  orbitBox.classList.toggle('paused', p)
  motionBtn.setAttribute('aria-label', p ? 'Play motion' : 'Pause motion')
  if (!p) { last = performance.now(); requestAnimationFrame(tick) }
}
motionBtn.addEventListener('click', () => setPaused(!paused))

/* Reveal on scroll. Items leave through whichever edge they scroll past and return the same way. */
const seen = new IntersectionObserver(list => list.forEach(e => {
  const el = e.target
  if (!e.isIntersecting) el.classList.toggle('above', e.boundingClientRect.top < innerHeight / 2)
  el.classList.toggle('in', e.isIntersecting)
}), { threshold: .1, rootMargin: '-70px 0px -7% 0px' })
$$('[data-reveal]').forEach(el => seen.observe(el))

/* Timeline progress and current section in the menu */
const jobs = document.querySelector('.jobs')
const track = document.querySelector('.track')
const jobItems = $$('.job')
const links = $$('#menu a[href^="#"]').map(a => ({ a, el: document.querySelector(a.hash) }))
function onScroll() {
  const line = innerHeight * .6
  // Offsets ignore the reveal animation, so the line always ends on the last point.
  const lastJob = jobItems[jobItems.length - 1], end = lastJob.lastElementChild
  const inner = end.offsetParent === lastJob ? end.offsetTop : end.offsetTop - lastJob.offsetTop
  track.style.setProperty('--len', lastJob.offsetTop + inner + 14 - track.offsetTop + 'px')
  const t = track.getBoundingClientRect()
  track.style.setProperty('--p', Math.max(0, Math.min(1, (line - t.top) / t.height)).toFixed(4))
  jobItems.forEach(j => j.classList.toggle('reached', j.lastElementChild.getBoundingClientRect().top + 14 < line))
  let here = null
  for (const l of links) if (l.el.getBoundingClientRect().top < innerHeight * .45) here = l
  if (innerHeight + scrollY > document.body.scrollHeight - 40) here = links[links.length - 1]
  links.forEach(l => l.a.classList.toggle('here', l === here))
  if (paused) drawSky()
}
addEventListener('scroll', onScroll, { passive: true })
addEventListener('resize', onScroll)

/* Images lean slightly towards the pointer */
if (matchMedia('(hover: hover)').matches && !calm.matches) $$('[data-tilt]').forEach(el => {
  el.addEventListener('pointermove', e => {
    const r = el.getBoundingClientRect()
    el.style.setProperty('--ry', ((e.clientX - r.left) / r.width - .5) * 7 + 'deg')
    el.style.setProperty('--rx', ((e.clientY - r.top) / r.height - .5) * -7 + 'deg')
    el.classList.add('tilting')
  })
  el.addEventListener('pointerleave', () => el.classList.remove('tilting'))
})

/* Skills: pick one to see where it was used */
const places = {
  bravella: ['Bravella Health', '#bravella', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6a2 2 0 0 1 2 2v2h4v13H3V7h4V5a2 2 0 0 1 2-2Zm0 4h6V5H9Zm-4 6v5h14v-5h-5v2h-4v-2Z"/></svg>'],
  anime: ['Anime Log', '#anime-log', '<img src="Images/anime-log.webp" alt="">'],
  cadence: ['Cadence', '#cadence', '<img src="Images/cadence.webp" alt="">'],
  way: ['Wayfarer', '#wayfarer', '<svg viewBox="0 0 24 24"><path d="M12 1.5a7.5 7.5 0 0 0-7.5 7.5c0 5.5 7.5 13.5 7.5 13.5S19.5 14.5 19.5 9A7.5 7.5 0 0 0 12 1.5Zm0 10.3A2.8 2.8 0 1 1 12 6.200a2.800 2.800 0 0 1 0 5.600Z"/></svg>'],
  anima: ['AnimaAI', '#animaai', '<svg viewBox="0 0 24 24"><path d="M12 11.500c-3 0-6 3.200-6 6.200 0 1.800 1.200 2.800 2.800 2.800 1.300 0 2-.6 3.200-.6s1.900.6 3.200.6c1.600 0 2.800-1 2.800-2.800 0-3-3-6.200-6-6.200Z"/><ellipse cx="4.600" cy="11" rx="2" ry="2.600"/><ellipse cx="9" cy="6.200" rx="2.100" ry="2.900"/><ellipse cx="15" cy="6.200" rx="2.100" ry="2.900"/><ellipse cx="19.400" cy="11" rx="2" ry="2.600"/></svg>'],
  just: ['Injustice in the Justice System', '#earlier', '<img src="Images/project1.webp" alt="">'],
  tw: ['Those Who Know', '#earlier', '<img src="Images/project2.webp" alt="">'],
  fs: ['File Sharing System', '#earlier', '<img src="Images/project4.webp" alt="">'],
  sp: ['Spam Detector', '#earlier', '<img src="Images/project5.webp" alt="">']
}
const used = document.querySelector('.used')
const bigLogo = used.querySelector('.big-logo')
const chips = $$('.chips button')
function pick(chip) {
  chips.forEach(c => c.setAttribute('aria-pressed', c === chip))
  bigLogo.style.cssText = chip.style.cssText
  bigLogo.innerHTML = chip.querySelector('svg').outerHTML
  used.querySelector('h3').textContent = chip.textContent
  used.querySelector('ul').innerHTML = chip.dataset.used.split(' ').map((k, i) =>
    `<li style="--i:${i}"><a href="${places[k][1]}"><span class="thumb">${places[k][2]}</span>${places[k][0]}</a></li>`).join('')
  used.classList.remove('swapping')
  void used.offsetWidth
  used.classList.add('swapping')
}
chips.forEach(c => c.addEventListener('click', () => {
  pick(c)
  // On small screens the details sit below the logos, so bring them into view.
  if (used.getBoundingClientRect().top > innerHeight * .7) used.scrollIntoView({ block: 'center' })
}))
pick(chips[0])

/* Resume and certificate viewer */
const viewer = document.querySelector('.viewer')
$$('.doc').forEach(d => d.addEventListener('click', () => {
  viewer.querySelector('b').textContent = d.dataset.title
  viewer.querySelector('a').href = d.dataset.pdf
  const img = viewer.querySelector('img')
  img.src = d.querySelector('img').src
  img.alt = d.dataset.title
  viewer.showModal()
  viewer.querySelector('.viewer-page').scrollTop = 0
}))
viewer.addEventListener('click', e => { if (e.target === viewer || e.target.closest('.close')) viewer.close() })

/* Copy email */
const copy = document.querySelector('.copy')
copy.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(copy.dataset.copy); copy.textContent = 'Email copied' }
  catch (e) { copy.textContent = 'Copy failed' }
  setTimeout(() => { copy.textContent = 'Copy email' }, 2000)
})

applyTheme(root.dataset.theme)
sizeSky()
measure()
onScroll()
setPaused(paused)
