<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useAppStore } from '@/stores/app';
import { getAppVersion } from '@/utils/tools'
import { useI18n } from 'vue-i18n'

const appVersion = getAppVersion()
const { t } = useI18n()
const appStore = useAppStore();
const isDark = computed(() => appStore.isDark);

const mobileOpen = ref(false);
const visMap = ref(new Set());

const featureIcons = [
  ['ri-brain-line', '#6C8AFF'], ['ri-flashlight-line', '#A78BFA'], ['ri-database-2-line', '#34D399'],
  ['ri-chat-smile-2-line', '#F59E0B'], ['ri-folder-line', '#F472B6'], ['ri-shield-check-line', '#38BDF8'],
  ['ri-note-line', '#8B5CF6'], ['ri-dashboard-3-line', '#EC4899'], ['ri-tools-line', '#14B8A6'],
]
const features = computed(() => featureIcons.map(([icon, accent], index) => ({
  icon, accent,
  title: t('landing.features.' + index + '.title'),
  desc: t('landing.features.' + index + '.description'),
  tags: [0, 1, 2, 3].map(tag => t('landing.features.' + index + '.tags.' + tag)),
})))

const localIcons = ['ri-lock-line', 'ri-speed-line', 'ri-wifi-off-line', 'ri-hard-drive-2-line']
const localReasons = computed(() => localIcons.map((icon, index) => ({
  icon,
  title: t('landing.localReasons.' + index + '.title'),
  desc: t('landing.localReasons.' + index + '.description'),
})))

const moduleIcons = [
  'ri-dashboard-3-line', 'ri-chat-smile-2-line', 'ri-sparkling-2-line', 'ri-flashlight-line', 'ri-tools-line',
  'ri-database-2-line', 'ri-folder-line', 'ri-note-line', 'ri-list-check-3', 'ri-file-chart-line',
]
const modules = computed(() => moduleIcons.map((icon, index) => ({
  icon,
  name: t('landing.modules.' + index + '.name'),
  desc: t('landing.modules.' + index + '.description'),
})))

const workflowSteps = computed(() => [0, 1, 2, 3].map(index => ({
  num: String(index + 1).padStart(2, '0'),
  title: t('landing.workflowSteps.' + index + '.title'),
  desc: t('landing.workflowSteps.' + index + '.description'),
})))

const archIcons = ['ri-server-line', 'ri-puzzle-line', 'ri-database-2-line', 'ri-palette-line']
const archCards = computed(() => archIcons.map((icon, index) => ({
  icon,
  title: t('landing.architecture.' + index + '.title'),
  desc: t('landing.architecture.' + index + '.description'),
  items: [0, 1, 2, 3].map(item => t('landing.architecture.' + index + '.items.' + item)),
})))

let observer = null;

onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) visMap.value.add(e.target.dataset.aId);
      });
    },
    { threshold: 0.1, rootMargin: '0px 0px -40px 0px' }
  );
  document.querySelectorAll('[data-a-id]').forEach((el) => observer.observe(el));
});

onBeforeUnmount(() => {
  observer?.disconnect();
});

function vis(id) {
  return visMap.value.has(id);
}
function scrollTo(id) {
  mobileOpen.value = false;
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
}
</script>

<template>
  <div class="lp" :class="isDark ? 'dark' : 'light'">
    <!-- ===== NAV ===== -->
    <header class="nav nav--solid">
      <div class="nav__inner">
        <a class="nav__brand" href="#">
          <img class="nav__logo" src="/logo.png" alt="" />
          <span class="nav__name">Reviva</span>
        </a>
        <nav class="nav__links" :class="{ 'nav__links--open': mobileOpen }">
          <button @click="scrollTo('features')">{{ t('landing.nav.features') }}</button>
          <button @click="scrollTo('local')">{{ t('landing.nav.local') }}</button>
          <button @click="scrollTo('workflow')">{{ t('landing.nav.workflow') }}</button>
          <button @click="scrollTo('modules')">{{ t('landing.nav.modules') }}</button>
          <button @click="scrollTo('architecture')">{{ t('landing.nav.architecture') }}</button>
          <button @click="scrollTo('download')">{{ t('landing.nav.download') }}</button>
        </nav>
        <div class="nav__right">
          <button
            class="nav__theme"
            @click="appStore.isDark = !isDark"
            :title="isDark ? t('landing.nav.lightMode') : t('landing.nav.darkMode')"
          >
            <i :class="isDark ? 'ri-sun-line' : 'ri-moon-line'" />
          </button>
          <a class="nav__gh" href="https://github.com" target="_blank" rel="noopener" :aria-label="t('landing.nav.github')">
            <i class="ri-github-fill" aria-hidden="true" />
          </a>
          <button class="nav__cta" @click="scrollTo('download')">{{ t('landing.nav.download') }}</button>
          <button class="nav__burger" :aria-label="t(mobileOpen ? 'landing.nav.closeMenu' : 'landing.nav.openMenu')" :aria-expanded="mobileOpen" @click="mobileOpen = !mobileOpen">
            <i :class="mobileOpen ? 'ri-close-line' : 'ri-menu-line'" />
          </button>
        </div>
      </div>
    </header>

    <!-- ===== HERO ===== -->
    <section class="hero">
      <div class="hero__inner">
        <div class="hero__text">
          <div class="hero__kicker">
            <span class="hero__dot" />
            {{ t('landing.hero.kicker') }}
          </div>
          <h1 class="hero__h1">
            {{ t('landing.hero.title') }}
            <br />
            {{ t('landing.hero.titleSecond') }}
          </h1>
          <p class="hero__p">
            {{ t('landing.hero.description') }}
            <strong>{{ t('landing.hero.platform') }}</strong>
            {{ t('landing.hero.descriptionRest') }}
          </p>
          <div class="hero__actions">
            <button class="btn btn--primary" @click="scrollTo('download')">
              <i class="ri-download-2-line" />
              {{ t('landing.hero.download') }}
            </button>
            <button class="btn btn--outline" @click="scrollTo('features')">
              {{ t('landing.hero.more') }}
              <i class="ri-arrow-right-line" />
            </button>
          </div>
          <div class="hero__meta">
            <span>
              <i class="ri-windows-fill" />
              Windows
            </span>
            <span>
              <i class="ri-apple-fill" />
              macOS
            </span>
            <span>
              <i class="ri-ubuntu-fill" />
              Linux
            </span>
            <span class="hero__sep">|</span>
            <span>{{appVersion}}</span>
          </div>
        </div>

        <div class="hero__visual">
          <div class="mockup">
            <div class="mockup__bar">
              <span class="mockup__dot mockup__dot--r" />
              <span class="mockup__dot mockup__dot--y" />
              <span class="mockup__dot mockup__dot--g" />
              <span class="mockup__title">{{ t('landing.demo.title') }}</span>
            </div>
            <div class="mockup__body">
              <aside class="mockup__side">
                <div class="mockup__navi mockup__navi--active">
                  <i class="ri-chat-smile-2-line" />
                  <span>{{ t('landing.demo.workchat') }}</span>
                </div>
                <div class="mockup__navi">
                  <i class="ri-sparkling-2-line" />
                  <span>{{ t('landing.demo.agents') }}</span>
                </div>
                <div class="mockup__navi">
                  <i class="ri-flashlight-line" />
                  <span>Skills</span>
                </div>
                <div class="mockup__navi">
                  <i class="ri-database-2-line" />
                  <span>{{ t('landing.demo.spaces') }}</span>
                </div>
                <div class="mockup__navi">
                  <i class="ri-folder-line" />
                  <span>{{ t('landing.demo.documents') }}</span>
                </div>
                <div class="mockup__navi">
                  <i class="ri-note-line" />
                  <span>{{ t('landing.demo.notes') }}</span>
                </div>
                <div class="mockup__navi">
                  <i class="ri-dashboard-3-line" />
                  <span>{{ t('landing.demo.dashboard') }}</span>
                </div>
              </aside>
              <main class="mockup__main">
                <div class="mockup__head">
                  <div class="mockup__avatar"><i class="ri-robot-2-line" /></div>
                  <div>
                    <div class="mockup__agent">Research Agent</div>
                    <div class="mockup__status">{{ t('landing.demo.online') }}</div>
                  </div>
                </div>
                <div class="mockup__msgs">
                  <div class="mockup__msg mockup__msg--u">
                    帮我分析这篇论文的核心论点，用中文总结
                  </div>
                  <div class="mockup__msg mockup__msg--a">
                    <span class="typing">
                      <i />
                      <i />
                      <i />
                    </span>
                    正在分析文档内容，已检索知识库中的 3 篇相关文献...
                  </div>
                </div>
                <div class="mockup__ref">
                  <i class="ri-attachment-line" />
                  <span>论文_深度学习综述.pdf</span>
                  <span class="mockup__ref-tag">{{ t('landing.demo.referenceTag') }}</span>
                </div>
                <div class="mockup__input">
                  <span>{{ t('landing.demo.input') }}</span>
                  <span class="mockup__send"><i class="ri-send-plane-fill" /></span>
                </div>
              </main>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ===== STATEMENT ===== -->
    <section class="statement">
      <div class="statement__inner">
        <p class="statement__text">
          {{ t('landing.statement.first') }}
          <br />
          <strong>{{ t('landing.statement.second') }}</strong>
        </p>
      </div>
    </section>

    <!-- ===== FEATURES ===== -->
    <section id="features" class="sec">
      <div class="sec__inner">
        <div class="sec__head" data-a-id="f-head">
          <div class="sec__tag" :class="{ 'fade-up': vis('f-head') }">{{ t('landing.section.featuresTag') }}</div>
          <h2 class="sec__h2" :class="{ 'fade-up': vis('f-head') }">
            {{ t('landing.section.featuresTitle') }}
          </h2>
          <p class="sec__p" :class="{ 'fade-up': vis('f-head') }">
            {{ t('landing.section.featuresDescription') }}
          </p>
        </div>

        <div class="feat-grid">
          <div
            v-for="(f, i) in features"
            :key="i"
            class="feat"
            :data-a-id="'f-' + i"
            :class="{ 'fade-up': vis('f-' + i) }"
            :style="{ '--d': i * 50 + 'ms', '--accent': f.accent }"
          >
            <div class="feat__icon"><i :class="f.icon" /></div>
            <h3 class="feat__title">{{ f.title }}</h3>
            <p class="feat__desc">{{ f.desc }}</p>
            <div class="feat__tags">
              <span v-for="t in f.tags" :key="t" class="feat__tag">{{ t }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ===== WHY LOCAL-FIRST ===== -->
    <section id="local" class="sec sec--alt">
      <div class="sec__inner">
        <div class="sec__head" data-a-id="loc-head">
          <div class="sec__tag" :class="{ 'fade-up': vis('loc-head') }">{{ t('landing.section.localTag') }}</div>
          <h2 class="sec__h2" :class="{ 'fade-up': vis('loc-head') }">{{ t('landing.section.localTitle') }}</h2>
          <p class="sec__p" :class="{ 'fade-up': vis('loc-head') }">
            {{ t('landing.section.localDescription') }}
          </p>
        </div>

        <div class="loc-grid">
          <div
            v-for="(r, i) in localReasons"
            :key="i"
            class="loc-card"
            :data-a-id="'loc-' + i"
            :class="{ 'fade-up': vis('loc-' + i) }"
            :style="{ '--d': i * 80 + 'ms' }"
          >
            <div class="loc-card__icon"><i :class="r.icon" /></div>
            <h3>{{ r.title }}</h3>
            <p>{{ r.desc }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- ===== WORKFLOW ===== -->
    <section id="workflow" class="sec">
      <div class="sec__inner">
        <div class="sec__head" data-a-id="w-head">
          <div class="sec__tag" :class="{ 'fade-up': vis('w-head') }">{{ t('landing.section.workflowTag') }}</div>
          <h2 class="sec__h2" :class="{ 'fade-up': vis('w-head') }">{{ t('landing.section.workflowTitle') }}</h2>
        </div>

        <div class="steps">
          <div
            v-for="(s, i) in workflowSteps"
            :key="i"
            class="step"
            :data-a-id="'w-' + i"
            :class="{ 'fade-up': vis('w-' + i) }"
            :style="{ '--d': i * 80 + 'ms' }"
          >
            <span class="step__num">{{ s.num }}</span>
            <h3 class="step__title">{{ s.title }}</h3>
            <p class="step__desc">{{ s.desc }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- ===== MODULES ===== -->
    <section id="modules" class="sec sec--alt">
      <div class="sec__inner">
        <div class="sec__head" data-a-id="m-head">
          <div class="sec__tag" :class="{ 'fade-up': vis('m-head') }">{{ t('landing.section.modulesTag') }}</div>
          <h2 class="sec__h2" :class="{ 'fade-up': vis('m-head') }">{{ t('landing.section.modulesTitle') }}</h2>
          <p class="sec__p" :class="{ 'fade-up': vis('m-head') }">
            {{ t('landing.section.modulesDescription') }}
          </p>
        </div>

        <div class="mod-grid">
          <div
            v-for="(m, i) in modules"
            :key="i"
            class="mod"
            :data-a-id="'m-' + i"
            :class="{ 'fade-up': vis('m-' + i) }"
            :style="{ '--d': i * 40 + 'ms' }"
          >
            <i :class="m.icon" class="mod__icon" />
            <div>
              <span class="mod__name">{{ m.name }}</span>
              <span class="mod__desc">{{ m.desc }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ===== ARCHITECTURE ===== -->
    <section id="architecture" class="sec">
      <div class="sec__inner">
        <div class="sec__head" data-a-id="a-head">
          <div class="sec__tag" :class="{ 'fade-up': vis('a-head') }">{{ t('landing.section.architectureTag') }}</div>
          <h2 class="sec__h2" :class="{ 'fade-up': vis('a-head') }">{{ t('landing.section.architectureTitle') }}</h2>
          <p class="sec__p" :class="{ 'fade-up': vis('a-head') }">
            {{ t('landing.section.architectureDescription') }}
          </p>
        </div>

        <div class="arch-grid">
          <div
            v-for="(a, i) in archCards"
            :key="i"
            class="arch"
            :data-a-id="'a-' + i"
            :class="{ 'fade-up': vis('a-' + i) }"
            :style="{ '--d': i * 80 + 'ms' }"
          >
            <div class="arch__icon"><i :class="a.icon" /></div>
            <h3>{{ a.title }}</h3>
            <p class="arch__desc">{{ a.desc }}</p>
            <ul>
              <li v-for="item in a.items" :key="item">
                <i class="ri-check-line" />
                {{ item }}
              </li>
            </ul>
          </div>
        </div>

        <div
          class="tech-row"
          data-a-id="tech"
          :class="{ 'fade-up': vis('tech') }"
          style="--d: 100ms"
        >
          <span
            v-for="t in [
              'Electron 30',
              'Vue 3',
              'Vite 5',
              'Pinia',
              'Naive UI',
              'UnoCSS',
              'SQLite',
              'LangChain',
              'better-sqlite3',
              'Axios'
            ]"
            :key="t"
            class="tech-pill"
          >
            {{ t }}
          </span>
        </div>
      </div>
    </section>

    <!-- ===== DOWNLOAD ===== -->
    <section id="download" class="sec sec--cta">
      <div class="sec__inner" data-a-id="cta" :class="{ 'fade-up': vis('cta') }">
        <h2 class="cta__h2">{{ t('landing.downloadSection.title') }}</h2>
        <p class="cta__p">{{ t('landing.downloadSection.description') }}</p>

        <div class="dl-grid">
          <button class="dl-card">
            <i class="ri-windows-fill dl-card__icon" />
            <div>
              <span class="dl-card__os">Windows</span>
              <span class="dl-card__info">64-bit · 95 MB</span>
            </div>
            <i class="ri-download-2-line dl-card__arrow" />
          </button>
          <button class="dl-card">
            <i class="ri-apple-fill dl-card__icon" />
            <div>
              <span class="dl-card__os">macOS</span>
              <span class="dl-card__info">Apple Silicon · 88 MB</span>
            </div>
            <i class="ri-download-2-line dl-card__arrow" />
          </button>
          <button class="dl-card">
            <i class="ri-ubuntu-fill dl-card__icon" />
            <div>
              <span class="dl-card__os">Linux</span>
              <span class="dl-card__info">AppImage · 92 MB</span>
            </div>
            <i class="ri-download-2-line dl-card__arrow" />
          </button>
        </div>

        <div class="cta__gh">
          <i class="ri-github-fill" />
          <span>{{ t('landing.downloadSection.github') }}</span>
        </div>
      </div>
    </section>

    <!-- ===== FOOTER ===== -->
    <footer class="foot">
      <div class="foot__inner">
        <div class="foot__top">
          <div class="foot__brand">
            <img class="foot__logo" src="/logo.png" alt="" />
            <span>Reviva</span>
          </div>
          <div class="foot__cols">
            <div class="foot__col">
              <h4>{{ t('landing.footer.product') }}</h4>
              <a href="#">{{ t('landing.footer.features') }}</a>
              <a href="#">{{ t('landing.footer.changelog') }}</a>
              <a href="#">{{ t('landing.footer.roadmap') }}</a>
            </div>
            <div class="foot__col">
              <h4>{{ t('landing.footer.resources') }}</h4>
              <a href="#/docs">{{ t('landing.footer.docs') }}</a>
              <a href="#">GitHub</a>
              <a href="#">{{ t('landing.footer.api') }}</a>
            </div>
            <div class="foot__col">
              <h4>{{ t('landing.footer.community') }}</h4>
              <a href="#">Discord</a>
              <a href="#">{{ t('landing.footer.discussion') }}</a>
              <a href="#">{{ t('landing.footer.feedback') }}</a>
            </div>
            <div class="foot__col">
              <h4>{{ t('landing.footer.legal') }}</h4>
              <a href="#">{{ t('landing.footer.privacy') }}</a>
              <a href="#">{{ t('landing.footer.terms') }}</a>
              <a href="#">{{ t('landing.footer.license') }}</a>
            </div>
          </div>
        </div>
        <div class="foot__bottom">
          <span>{{ t('landing.footer.copyright') }}</span>
        </div>
      </div>
    </footer>
  </div>
</template>

<style scoped>
/* ===========================
   LANDING PAGE — STANDALONE
   =========================== */

.lp {
  --max-w: 1140px;
  --nav-h: 64px;
  position: fixed;
  inset: 0;
  overflow-x: hidden;
  overflow-y: auto;
  font-family:
    Inter,
    -apple-system,
    'SF Pro Text',
    'Segoe UI',
    sans-serif;
  -webkit-font-smoothing: antialiased;
  scroll-behavior: smooth;
  line-height: 1.6;
}

/* --- Theme --- */
.dark {
  --bg-0: #0c0c10;
  --bg-1: #141418;
  --bg-2: #1c1c22;
  --bg-3: #24242c;
  --bg-card: #18181e;
  --border: #2a2a34;
  --border-h: #3a3a48;
  --t1: #eaeaf0;
  --t2: #a0a0b0;
  --t3: #6a6a7e;
  --t4: #4a4a5e;
  --accent: #6c8aff;
  --accent-soft: rgba(108, 138, 255, 0.1);
  --glass: rgba(12, 12, 16, 0.82);
  --glass-b: rgba(42, 42, 52, 0.5);
  --shadow: 0 2px 16px rgba(0, 0, 0, 0.25);
  --shadow-lg: 0 8px 40px rgba(0, 0, 0, 0.35);
}
.light {
  --bg-0: #f7f6f4;
  --bg-1: #ffffff;
  --bg-2: #f0efed;
  --bg-3: #e8e7e5;
  --bg-card: #ffffff;
  --border: #e0dedb;
  --border-h: #d0cec9;
  --t1: #1a1a24;
  --t2: #5a5a6e;
  --t3: #8a8a9e;
  --t4: #b4b4c0;
  --accent: #4a6cff;
  --accent-soft: rgba(74, 108, 255, 0.07);
  --glass: rgba(255, 255, 255, 0.82);
  --glass-b: rgba(224, 222, 219, 0.5);
  --shadow: 0 2px 16px rgba(0, 0, 0, 0.06);
  --shadow-lg: 0 8px 40px rgba(0, 0, 0, 0.08);
}

/* --- NAV --- */
.nav {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 200;
  height: var(--nav-h);
  transition:
    background 0.25s,
    border-color 0.25s,
    box-shadow 0.25s;
  border-bottom: 1px solid transparent;
}
.nav--solid {
  background: var(--glass);
  backdrop-filter: blur(16px) saturate(1.3);
  -webkit-backdrop-filter: blur(16px) saturate(1.3);
  border-color: var(--glass-b);
  box-shadow: var(--shadow);
}
.nav__inner {
  max-width: var(--max-w);
  margin: 0 auto;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
}
.nav__brand {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: var(--t1);
}
.nav__logo {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--accent);
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 15px;
}
.nav__name {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.02em;
}
.nav__links {
  display: flex;
  gap: 2px;
}
.nav__links button {
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--t2);
  background: none;
  border: none;
  cursor: pointer;
  transition:
    color 0.15s,
    background 0.15s;
}
.nav__links button:hover {
  color: var(--t1);
  background: var(--accent-soft);
}
.nav__right {
  display: flex;
  align-items: center;
  gap: 6px;
}
.nav__theme,
.nav__gh {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  font-size: 17px;
  color: var(--t3);
  background: none;
  border: none;
  cursor: pointer;
  transition:
    color 0.15s,
    background 0.15s;
  text-decoration: none;
}
.nav__theme:hover,
.nav__gh:hover {
  color: var(--t1);
  background: var(--accent-soft);
}
.nav__gh {
  font-size: 19px;
}
.nav__cta {
  padding: 7px 18px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #fff;
  background: var(--accent);
  border: none;
  cursor: pointer;
  transition: opacity 0.15s;
}
.nav__cta:hover {
  opacity: 0.88;
}
.nav__burger {
  display: none;
  width: 36px;
  height: 36px;
  border-radius: 8px;
  place-items: center;
  font-size: 20px;
  color: var(--t2);
  background: none;
  border: none;
  cursor: pointer;
}

/* --- HERO --- */
.hero {
  padding-top: calc(var(--nav-h) + 56px);
  padding-bottom: 80px;
  background: var(--bg-0);
}
.hero__inner {
  max-width: var(--max-w);
  margin: 0 auto;
  padding: 0 24px;
  display: grid;
  grid-template-columns: 1fr 1.15fr;
  gap: 64px;
  align-items: center;
}
.hero__kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
  color: var(--t3);
  margin-bottom: 20px;
}
.hero__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #34d399;
}
.hero__h1 {
  font-size: clamp(32px, 4.2vw, 52px);
  font-weight: 800;
  line-height: 1.18;
  letter-spacing: -0.035em;
  color: var(--t1);
  margin-bottom: 20px;
}
.hero__p {
  font-size: 16px;
  line-height: 1.7;
  color: var(--t2);
  margin-bottom: 32px;
  max-width: 460px;
}
.hero__p strong {
  color: var(--t1);
  font-weight: 600;
}
.hero__actions {
  display: flex;
  gap: 12px;
  margin-bottom: 28px;
  flex-wrap: wrap;
}
.hero__meta {
  display: flex;
  align-items: center;
  gap: 14px;
  font-size: 12px;
  color: var(--t4);
}
.hero__meta i {
  margin-right: 3px;
}
.hero__sep {
  color: var(--border);
}

/* --- Buttons --- */
.btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 12px 24px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  border: none;
  cursor: pointer;
  transition: all 0.2s;
}
.btn--primary {
  color: #fff;
  background: var(--accent);
  box-shadow: 0 2px 12px rgba(74, 108, 255, 0.25);
}
.btn--primary:hover {
  opacity: 0.9;
  transform: translateY(-1px);
  box-shadow: 0 4px 20px rgba(74, 108, 255, 0.3);
}
.btn--primary i {
  font-size: 16px;
}
.btn--outline {
  color: var(--t1);
  background: transparent;
  border: 1px solid var(--border);
}
.btn--outline:hover {
  border-color: var(--border-h);
  background: var(--accent-soft);
}
.btn--outline i {
  font-size: 14px;
}

/* --- MOCKUP --- */
.hero__visual {
  position: relative;
}
.mockup {
  border-radius: 12px;
  overflow: hidden;
  background: var(--bg-card);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-lg);
}
.mockup__bar {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 10px 14px;
  background: var(--bg-2);
  border-bottom: 1px solid var(--border);
}
.mockup__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.mockup__dot--r {
  background: #ff5f57;
}
.mockup__dot--y {
  background: #ffbd2e;
}
.mockup__dot--g {
  background: #28c840;
}
.mockup__title {
  margin-left: auto;
  margin-right: auto;
  font-size: 11px;
  font-weight: 600;
  color: var(--t3);
}
.mockup__body {
  display: flex;
  height: 320px;
}
.mockup__side {
  width: 160px;
  padding: 10px 8px;
  border-right: 1px solid var(--border);
  background: var(--bg-2);
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.mockup__navi {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 6px;
  font-size: 11.5px;
  color: var(--t3);
}
.mockup__navi i {
  font-size: 14px;
  width: 16px;
  text-align: center;
}
.mockup__navi--active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}
.mockup__main {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 14px 16px;
}
.mockup__head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 12px;
}
.mockup__avatar {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: var(--accent-soft);
  display: grid;
  place-items: center;
  color: var(--accent);
  font-size: 16px;
}
.mockup__agent {
  font-size: 12px;
  font-weight: 600;
  color: var(--t1);
}
.mockup__status {
  font-size: 10px;
  color: var(--t3);
}
.mockup__msgs {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.mockup__msg {
  max-width: 75%;
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 11.5px;
  line-height: 1.5;
}
.mockup__msg--u {
  align-self: flex-end;
  background: var(--accent);
  color: #fff;
  border-bottom-right-radius: 3px;
}
.mockup__msg--a {
  background: var(--bg-3);
  color: var(--t2);
  border-bottom-left-radius: 3px;
}
.typing {
  display: inline-flex;
  gap: 3px;
  margin-right: 5px;
  vertical-align: middle;
}
.typing i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--accent);
  display: block;
  animation: typeBounce 1.2s ease-in-out infinite;
}
.typing i:nth-child(2) {
  animation-delay: 0.2s;
}
.typing i:nth-child(3) {
  animation-delay: 0.4s;
}
.mockup__ref {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  margin-top: 8px;
  border-radius: 6px;
  background: var(--bg-2);
  font-size: 10.5px;
  color: var(--t3);
}
.mockup__ref i {
  font-size: 12px;
}
.mockup__ref-tag {
  margin-left: auto;
  font-size: 9px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}
.mockup__input {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--bg-3);
  border: 1px solid var(--border);
  font-size: 11px;
  color: var(--t4);
  margin-top: 8px;
}
.mockup__send {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: var(--accent);
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 11px;
}

/* --- STATEMENT --- */
.statement {
  padding: 80px 24px;
  background: var(--bg-1);
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
}
.statement__inner {
  max-width: 700px;
  margin: 0 auto;
  text-align: center;
}
.statement__text {
  font-size: clamp(20px, 2.8vw, 28px);
  line-height: 1.5;
  color: var(--t2);
  font-weight: 400;
}
.statement__text strong {
  color: var(--t1);
  font-weight: 700;
}

/* --- SECTIONS --- */
.sec {
  padding: 96px 24px;
  background: var(--bg-0);
}
.sec--alt {
  background: var(--bg-1);
}
.sec__inner {
  max-width: var(--max-w);
  margin: 0 auto;
}
.sec__head {
  text-align: center;
  margin-bottom: 56px;
}
.sec__tag {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--accent);
  margin-bottom: 14px;
}
.sec__h2 {
  font-size: clamp(26px, 3.2vw, 38px);
  font-weight: 800;
  letter-spacing: -0.03em;
  color: var(--t1);
  margin-bottom: 10px;
}
.sec__p {
  font-size: 15px;
  color: var(--t2);
  max-width: 500px;
  margin: 0 auto;
}

/* --- FEATURE GRID --- */
.feat-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1px;
  background: var(--border);
  border: 1px solid var(--border);
  border-radius: 12px;
  overflow: hidden;
}
.feat {
  padding: 32px 28px;
  background: var(--bg-0);
  transition: background 0.2s;
}
.feat:hover {
  background: var(--bg-2);
}
.feat__icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  font-size: 18px;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  margin-bottom: 18px;
}
.feat__title {
  font-size: 15px;
  font-weight: 700;
  color: var(--t1);
  margin-bottom: 8px;
}
.feat__desc {
  font-size: 13px;
  line-height: 1.65;
  color: var(--t2);
  margin-bottom: 14px;
}
.feat__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.feat__tag {
  padding: 3px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 500;
  color: var(--t3);
  background: var(--bg-3);
}

/* --- LOCAL-FIRST --- */
.loc-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}
.loc-card {
  padding: 32px 28px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--bg-0);
  transition: border-color 0.2s;
}
.loc-card:hover {
  border-color: var(--border-h);
}
.loc-card__icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: rgba(52, 211, 153, 0.1);
  color: #34d399;
  display: grid;
  place-items: center;
  font-size: 18px;
  margin-bottom: 18px;
}
.loc-card h3 {
  font-size: 16px;
  font-weight: 700;
  color: var(--t1);
  margin-bottom: 8px;
}
.loc-card p {
  font-size: 13px;
  line-height: 1.65;
  color: var(--t2);
}

/* --- WORKFLOW STEPS --- */
.steps {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;
}
.step {
  position: relative;
  padding: 28px 24px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--bg-1);
}
.step__num {
  display: block;
  font-size: 32px;
  font-weight: 800;
  color: var(--accent);
  opacity: 0.2;
  margin-bottom: 12px;
  letter-spacing: -0.04em;
}
.step__title {
  font-size: 16px;
  font-weight: 700;
  color: var(--t1);
  margin-bottom: 6px;
}
.step__desc {
  font-size: 13px;
  line-height: 1.6;
  color: var(--t2);
}

/* --- MODULES --- */
.mod-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 12px;
}
.mod {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 14px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--bg-0);
  transition:
    border-color 0.2s,
    background 0.2s;
}
.mod:hover {
  border-color: var(--border-h);
  background: var(--bg-2);
}
.mod__icon {
  font-size: 20px;
  color: var(--accent);
  flex-shrink: 0;
}
.mod__name {
  display: block;
  font-size: 13px;
  font-weight: 700;
  color: var(--t1);
}
.mod__desc {
  display: block;
  font-size: 11px;
  color: var(--t3);
  margin-top: 1px;
}

/* --- ARCHITECTURE --- */
.arch-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
  margin-bottom: 40px;
}
.arch {
  padding: 28px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  transition: border-color 0.2s;
}
.arch:hover {
  border-color: var(--border-h);
}
.arch__icon {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent);
  display: grid;
  place-items: center;
  font-size: 17px;
  margin-bottom: 16px;
}
.arch h3 {
  font-size: 15px;
  font-weight: 700;
  color: var(--t1);
  margin-bottom: 8px;
}
.arch__desc {
  font-size: 13px;
  line-height: 1.6;
  color: var(--t2);
  margin-bottom: 14px;
}
.arch ul {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.arch li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--t2);
}
.arch li i {
  color: #34d399;
  font-size: 13px;
}

/* Tech pills */
.tech-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.tech-pill {
  padding: 6px 16px;
  border-radius: 100px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--t2);
  background: var(--bg-2);
  border: 1px solid var(--border);
}

/* --- CTA / DOWNLOAD --- */
.sec--cta {
  background: var(--bg-1);
  text-align: center;
  border-top: 1px solid var(--border);
}
.cta__h2 {
  font-size: clamp(26px, 3.2vw, 38px);
  font-weight: 800;
  letter-spacing: -0.03em;
  color: var(--t1);
  margin-bottom: 10px;
}
.cta__p {
  font-size: 15px;
  color: var(--t2);
  margin-bottom: 40px;
}
.dl-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  max-width: 680px;
  margin: 0 auto 32px;
}
.dl-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 20px;
  border-radius: 12px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  cursor: pointer;
  transition: all 0.2s;
  text-align: left;
}
.dl-card:hover {
  border-color: var(--accent);
  transform: translateY(-2px);
  box-shadow: var(--shadow);
}
.dl-card__icon {
  font-size: 24px;
  color: var(--t2);
  flex-shrink: 0;
}
.dl-card__os {
  display: block;
  font-size: 14px;
  font-weight: 700;
  color: var(--t1);
}
.dl-card__info {
  display: block;
  font-size: 11px;
  color: var(--t3);
  margin-top: 1px;
}
.dl-card__arrow {
  margin-left: auto;
  font-size: 18px;
  color: var(--t4);
  transition: color 0.2s;
}
.dl-card:hover .dl-card__arrow {
  color: var(--accent);
}
.cta__gh {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--t3);
}
.cta__gh i {
  font-size: 18px;
}

/* --- FOOTER --- */
.foot {
  padding: 48px 24px 24px;
  border-top: 1px solid var(--border);
  background: var(--bg-0);
}
.foot__inner {
  max-width: var(--max-w);
  margin: 0 auto;
}
.foot__top {
  display: flex;
  justify-content: space-between;
  gap: 48px;
  margin-bottom: 40px;
}
.foot__brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 700;
  color: var(--t1);
  flex-shrink: 0;
}
.foot__logo {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: var(--accent);
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 14px;
}
.foot__cols {
  display: flex;
  gap: 48px;
}
.foot__col h4 {
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--t1);
  margin-bottom: 14px;
}
.foot__col a {
  display: block;
  font-size: 13px;
  color: var(--t3);
  text-decoration: none;
  margin-bottom: 8px;
  transition: color 0.15s;
}
.foot__col a:hover {
  color: var(--t1);
}
.foot__bottom {
  padding-top: 20px;
  border-top: 1px solid var(--border);
  font-size: 12px;
  color: var(--t4);
}

/* --- ANIMATIONS --- */
.fade-up {
  animation: fadeUp 0.5s ease both;
  animation-delay: var(--d, 0ms);
}
@keyframes fadeUp {
  from {
    opacity: 0;
    transform: translateY(24px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@keyframes typeBounce {
  0%,
  60%,
  100% {
    transform: translateY(0);
    opacity: 0.35;
  }
  30% {
    transform: translateY(-3px);
    opacity: 1;
  }
}

/* ===========================
   RESPONSIVE BREAKPOINTS
   =========================== */

/* Tablet: <= 1024px */
@media (max-width: 1024px) {
  .hero__inner {
    grid-template-columns: 1fr;
    gap: 48px;
    text-align: center;
  }
  .hero__p {
    max-width: none;
  }
  .hero__actions {
    justify-content: center;
  }
  .hero__meta {
    justify-content: center;
  }
  .hero__visual {
    max-width: 640px;
    margin: 0 auto;
  }

  .feat-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .loc-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .steps {
    grid-template-columns: repeat(2, 1fr);
  }
  .mod-grid {
    grid-template-columns: repeat(3, 1fr);
  }
  .arch-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .dl-grid {
    grid-template-columns: repeat(3, 1fr);
  }
  .foot__top {
    flex-direction: column;
    gap: 32px;
  }
}

/* Mobile: <= 768px */
@media (max-width: 768px) {
  .lp {
    --nav-h: 56px;
  }

  .nav__links {
    display: none;
    position: fixed;
    top: var(--nav-h);
    left: 0;
    right: 0;
    background: var(--glass);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
    border-bottom: 1px solid var(--glass-b);
    flex-direction: column;
    padding: 8px 16px;
    z-index: 199;
  }
  .nav__links--open {
    display: flex;
  }
  .nav__links button {
    padding: 12px 14px;
    text-align: left;
    border-radius: 8px;
    font-size: 14px;
  }
  .nav__burger {
    display: grid;
  }
  .nav__cta {
    display: none;
  }

  .hero {
    padding-top: calc(var(--nav-h) + 40px);
    padding-bottom: 56px;
  }
  .hero__h1 {
    font-size: 30px;
  }
  .hero__p {
    font-size: 14px;
  }

  .mockup__body {
    height: 240px;
  }
  .mockup__side {
    width: 120px;
  }
  .mockup__navi {
    padding: 5px 8px;
    font-size: 10px;
  }
  .mockup__navi i {
    font-size: 12px;
  }

  .statement {
    padding: 56px 24px;
  }

  .sec {
    padding: 64px 20px;
  }
  .sec--alt {
    padding: 64px 20px;
  }
  .sec__head {
    margin-bottom: 36px;
  }

  .feat-grid {
    grid-template-columns: 1fr;
  }
  .feat {
    padding: 24px 20px;
  }

  .loc-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }

  .steps {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .step {
    display: grid;
    grid-template-columns: auto 1fr;
    grid-template-rows: auto auto;
    gap: 0 16px;
    padding: 20px;
  }
  .step__num {
    grid-row: 1 / 3;
    align-self: center;
    font-size: 24px;
    margin-bottom: 0;
  }
  .step__title {
    margin-bottom: 2px;
  }
  .step__desc {
    font-size: 12px;
  }

  .mod-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .arch-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .arch {
    padding: 22px;
  }

  .dl-grid {
    grid-template-columns: 1fr;
    max-width: 340px;
  }

  .foot__top {
    flex-direction: column;
    gap: 28px;
  }
  .foot__cols {
    flex-wrap: wrap;
    gap: 28px;
  }
  .foot__bottom {
    text-align: center;
  }
}

/* Small mobile: <= 480px */
@media (max-width: 480px) {
  .hero__h1 {
    font-size: 26px;
  }
  .hero__actions {
    flex-direction: column;
  }
  .hero__actions .btn {
    width: 100%;
    justify-content: center;
  }
  .hero__meta {
    flex-wrap: wrap;
    gap: 10px;
    justify-content: center;
  }

  .mockup__side {
    display: none;
  }
  .mockup__body {
    height: 200px;
  }

  .statement__text {
    font-size: 18px;
  }

  .sec__h2 {
    font-size: 22px;
  }

  .mod-grid {
    grid-template-columns: 1fr;
  }

  .foot__cols {
    gap: 20px;
  }
  .foot__col {
    min-width: 120px;
  }
}

@media (min-width: 769px) and (max-width: 900px) {
  :lang(en) .nav__links {
    display: none;
  }

  :lang(en) .nav__links--open {
    display: flex;
    position: fixed;
    top: var(--nav-h);
    left: 0;
    right: 0;
    z-index: 199;
    flex-direction: column;
    padding: 8px 16px;
    border-bottom: 1px solid var(--glass-b);
    background: var(--glass);
    backdrop-filter: blur(16px);
  }

  :lang(en) .nav__links button {
    padding: 12px 14px;
    text-align: left;
  }

  :lang(en) .nav__burger {
    display: grid;
  }

  :lang(en) .nav__cta {
    display: none;
  }
}
</style>
