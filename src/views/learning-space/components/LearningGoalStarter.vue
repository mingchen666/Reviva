<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  disabled: Boolean,
})
const emit = defineEmits(['update:modelValue', 'submit'])
const baseExamples = [
  { label: '从零学 Python', name: '从零学习 Python，写出一个实用小脚本' },
  { label: '线性代数', name: '理解向量、矩阵与线性变换之间的关系' },
  { label: '手机摄影', name: '学习摄影构图和用光，用手机拍出一组有主题的照片' },
  { label: '用英语介绍自己和工作', name: '练习日常英语表达，能自然地介绍自己和工作' },
  { label: '财务报表怎么看？', name: '学会阅读三张财务报表，理解一家公司的经营状况' },
  { label: '沿着时间线读懂一段历史', name: '围绕一个历史事件整理时间线，理解背景、人物与影响' },
  { label: '古诗词赏读', name: '结合背景、意象与节奏，读懂并赏析几首感兴趣的古诗词' },
  { label: '看懂论文方法', name: '读懂一篇论文的研究方法，梳理关键步骤' },
  { label: '生活里的概率与统计', name: '用生活中的例子理解概率、抽样与统计推断' },
  { label: '把一个复杂问题讲清楚', name: '练习有条理地表达观点，把一个复杂问题讲清楚' },
  { label: '读懂机器学习', name: '理解机器学习的基本流程，完成一个简单的预测项目' },
  { label: '用 Excel 分析数据', name: '学习 Excel 常用函数和数据透视表，完成一份分析报告' },
  { label: '用 SQL 查询数据', name: '学习 SQL 查询、分组和关联，回答一个实际业务问题' },
  { label: 'Git 协作', name: '理解 Git 的提交、分支和合并，完成一次协作流程' },
  { label: '数据结构该用在哪？', name: '用具体例子理解数组、链表、栈、队列与树的用途' },
  { label: '入门 JavaScript', name: '学习 JavaScript 基础，给网页添加一个实用交互' },
  { label: '大模型是怎样学会回答问题的？', name: '理解大语言模型的训练与推理，分清模型能力和使用边界' },
  { label: '程序在电脑里怎样运行？', name: '理解进程、内存和文件系统，讲清楚程序是怎样运行的' },
  { label: '认识生态系统', name: '从食物网、水循环和物种关系开始，理解一个生态系统中的相互影响' },
  { label: '练习数据可视化', name: '学会为不同数据选择图表，把一份数据的结论讲清楚' },
  { label: '整理读书笔记', name: '学习整理读书笔记，用自己的话归纳一本书的核心论点' },
  { label: '日常经济学', name: '用日常生活中的例子理解供需、机会成本与边际决策' },
  { label: '这段论证哪里有问题？', name: '学习识别论点、证据与常见逻辑谬误，分析一段真实论证' },
  { label: '读懂一篇英文长文', name: '练习拆解英语长句，独立读懂一篇感兴趣的英文文章' },
  { label: '写一个短篇故事', name: '从人物、冲突和情节开始，把一个生活片段写成短篇故事' },
  { label: '学做用户访谈', name: '学习设计访谈问题，完成一次访谈并整理可验证的发现' },
  { label: '传统节日从何而来？', name: '选择几个感兴趣的中国传统节日，了解它们的来源、习俗与文学记载' },
  { label: '练习信息排版', name: '学习对齐、间距和视觉层级，把一页复杂信息整理清楚' },
  { label: '剪出第一支短片', name: '学习剪辑、转场与声音衔接，完成一段简短的视频' },
  { label: '配色', name: '理解色相、明度和对比，为一个实际设计制定配色方案' },
  { label: '一首歌的和弦为什么好听？', name: '从节奏、音阶和和弦开始，听懂一首歌的基本结构' },
  { label: '今晚能看到哪些星星？', name: '认识常见星座和行星，制定一次适合初学者的观星计划' },
  { label: '打开网页时，网络里发生了什么？', name: '理解计算机网络，讲清楚一次网页请求的完整过程' },
  { label: '做出第一个个人网站', name: '从 HTML 和 CSS 开始，做出自己的第一个个人网站' },
  { label: '练习结构化写作', name: '练习组织观点与证据，把一个想法写成条理清楚的文章' },
  { label: '读懂一篇散文', name: '从叙述视角、语言和结构入手，赏析一篇感兴趣的散文' },
]
const moreExamples = [
  { label: '日语入门', name: '学习五十音和常用句型，用日语完成一段简单的自我介绍' },
  { label: '学做家常菜', name: '从备菜、火候和调味开始，学会独立完成三道家常菜' },
  { label: '人为什么会记错事情？', name: '从注意、记忆和认知偏差开始，理解心理学怎样研究日常行为' },
  { label: '哲学与日常选择', name: '围绕一个生活中的问题，比较几种哲学观点及其论证方式' },
  { label: '越位和阵型是怎么回事？', name: '学习足球基本规则、场上位置和常见战术，看懂一场比赛的关键变化' },
  { label: '理解高中物理', name: '从运动和受力开始，用图像与实验理解高中物理的基本概念' },
  { label: '化学反应为什么会发生？', name: '从原子、分子和化学键开始，理解常见化学反应为什么发生' },
  { label: '细胞里的分工', name: '了解细胞的结构与分工，梳理遗传信息传递的基本过程' },
  { label: '季风和洋流怎样影响天气？', name: '结合地图与身边的天气现象，理解地形、水循环和气候的联系' },
  { label: '观察身边的建筑', name: '从尺度、动线和采光开始，观察并分析一座熟悉的建筑' },
  { label: '看懂一幅名画', name: '结合构图、色彩与创作背景，写下一幅画的观察与理解' },
  { label: '电影怎样用镜头讲故事？', name: '从景别、剪辑与声音开始，分析一段电影场景怎样讲故事' },
  { label: '练习素描观察', name: '练习观察比例、结构和明暗，完成一幅日常物品的素描' },
  { label: '练字', name: '从基本笔画、结构和间距开始，制定一份日常硬笔练字计划' },
  { label: '弹第一首吉他曲', name: '学习调弦、基本和弦与节奏，弹唱一首适合初学者的歌曲' },
  { label: '学习钢琴和弦', name: '认识键盘、音程和基础和弦，为一段简单旋律配上伴奏' },
  { label: '从零练习法语发音和连读', name: '从字母、音素和连读开始，练习读出一段简单的法语自我介绍' },
  { label: '手冲咖啡为什么会酸或苦？', name: '了解研磨、水温和萃取时间，记录并比较几次手冲咖啡的结果' },
  { label: '养好一盆植物', name: '学习观察光照、土壤和浇水需求，为一盆植物制定养护记录' },
  { label: '从零学缝纫', name: '认识基础针法、面料和裁剪步骤，学习手缝一个简单的布袋' },
  { label: '微积分', name: '从变化率与累积量出发，理解导数、积分和它们的联系' },
  { label: '国际象棋', name: '认识棋子的走法与基本战术，复盘一局适合初学者的国际象棋' },
  { label: '学习围棋布局', name: '理解气、连接与地的基本概念，练习九路棋盘上的开局与收官' },
  { label: '自己规划一次周末旅行', name: '学习整理目的地信息、交通与时间约束，做一份可执行的旅行计划' },
  { label: '力量和耐力有什么不同？', name: '了解力量、耐力和灵活性的基本概念，读懂常见运动训练术语' },
  { label: '学过的东西总忘，怎么复习？', name: '学习主动回忆和间隔复习，把一个学习主题整理成可持续的复习计划' },
  { label: '写好工作汇报', name: '围绕进展、证据和下一步行动，把一项工作整理成简明的汇报' },
  { label: '做一场清楚的演讲', name: '为一个熟悉的话题组织开场、例子和结尾，完成一次三分钟演讲练习' },
  { label: '理解品牌与营销', name: '选择一个熟悉的产品，分析它服务谁、怎样表达价值以及如何触达用户' },
  { label: '学会项目管理', name: '把一个小项目拆成范围、里程碑和任务，练习跟踪进度与处理变化' },
  { label: '看懂游泳动作的配合', name: '了解自由泳中呼吸、划水和打腿的基本配合，整理线下学习时需要观察的动作要点' },
  { label: '写一个小游戏', name: '从输入、规则和反馈开始，用代码完成一个简单的互动小游戏' },
  { label: '插座里的电从哪里来？', name: '从能量转换、发电和用电出发，梳理日常电力系统的基本工作过程' },
  { label: '这条新闻的证据可靠吗？', name: '练习区分事实、观点与推测，为一篇报道检查来源和证据链' },
  { label: '读懂合同里的常见条款', name: '学习查找法律条文与识别基本法律关系，梳理日常合同中的常见概念' },
  { label: '做好一个月的收支预算', name: '学会记录和分类日常收支，为自己的一个月制定预算' },
]
const examples = baseExamples.flatMap((example, index) => [example, moreExamples[index]])
const exampleRows = Array.from({ length: 3 }, (_, row) => examples.filter((_, index) => index % 3 === row))
const root = ref(null)
const input = ref(null)
const brandAvailable = ref(true)
const focused = ref(false)
const visible = ref(false)
const pageVisible = ref(true)
const reducedMotion = ref(false)
const hoveredRows = new Set()
const focusedRows = new Set()
const rotating = computed(() => visible.value && pageVisible.value && !reducedMotion.value
  && !props.disabled)
const placeholderExamples = [
  '例如，从零开始学 Python，先掌握哪些基础？',
  '例如，英语听得懂，但开口总卡住，怎么练？',
  '例如，梳理一下中国古代史的朝代脉络',
  '例如，导数和积分之间到底有什么关系？',
  '例如，学摄影，从构图和用光开始',
  '例如，经济学里的供需关系怎么理解？',
  '例如，复习高中力学，重点补一下受力分析',
  '例如，零基础入门日语，从五十音学起',
  '例如，素描中的透视和明暗该怎么练？',
  '例如，系统了解心理学的几个基础流派',
  '例如，有一点 Excel 基础，接下来怎么学数据分析？',
  '例如，读古诗时，怎样理解诗里的意象？',
  '例如，补齐计算机网络基础，弄懂 TCP/IP',
  '例如，细胞是怎样储存和传递遗传信息的？',
  '例如，学一点乐理，搞懂音阶和和弦',
  '例如，议论文怎样组织论点、论据和论证？',
  '例如，概率统计学过就忘，帮我重新梳理一遍',
  '例如，地形、洋流和季风怎样影响气候？',
  '例如，练习逻辑推理，识别常见论证错误',
  '例如，天文学入门，先认识太阳系',
  '例如，项目管理有哪些值得先学的基础方法？',
  '例如，了解植物生长与光合作用的基本原理',
  '例如，运动生理学入门：力量和耐力有什么区别？',
  '例如，学会了国际象棋规则，接下来练什么？',
]
const placeholderText = ref(placeholderExamples[0])
const placeholderFading = ref(false)
const placeholderActive = computed(() => rotating.value && !focused.value && !props.modelValue)
let placeholderIndex = 0
let placeholderTimer
let frame = 0
let lastTime = 0
let lanes = []
let observer
let resizeObserver
let media

function queuePlaceholder(callback, delay) {
  placeholderTimer = setTimeout(() => {
    placeholderTimer = undefined
    if (placeholderActive.value) callback()
  }, delay)
}
function nextPlaceholder() {
  placeholderIndex = (placeholderIndex + 1) % placeholderExamples.length
  const characters = Array.from(placeholderExamples[placeholderIndex])
  let length = 3
  placeholderText.value = characters.slice(0, length).join('')
  placeholderFading.value = false
  const type = () => {
    placeholderText.value = characters.slice(0, ++length).join('')
    queuePlaceholder(length < characters.length ? type : fadePlaceholder, length < characters.length ? 58 : 4000)
  }
  queuePlaceholder(type, 58)
}
function fadePlaceholder() {
  placeholderFading.value = true
  queuePlaceholder(nextPlaceholder, 180)
}
function resetPlaceholder() {
  clearTimeout(placeholderTimer)
  placeholderTimer = undefined
  placeholderFading.value = false
  placeholderText.value = placeholderExamples[placeholderIndex]
  if (placeholderActive.value) queuePlaceholder(fadePlaceholder, 4000)
}
watch(placeholderActive, resetPlaceholder)

function stopRotation() { cancelAnimationFrame(frame); frame = 0; lastTime = 0 }
function startRotation() {
  stopRotation()
  if (!rotating.value) return
  for (const lane of lanes) lane.offset = lane.element.scrollLeft
  frame = requestAnimationFrame(advance)
}
function advance(time) {
  if (!rotating.value) { stopRotation(); return }
  const elapsed = lastTime ? Math.min(time - lastTime, 64) : 0
  lastTime = time
  for (const [index, lane] of lanes.entries()) {
    if (hoveredRows.has(index) || focusedRows.has(index) || time < lane.pauseUntil) {
      lane.offset = lane.element.scrollLeft
      continue
    }
    if (lane.cycle <= lane.viewportWidth) continue
    lane.offset = (lane.offset + elapsed * [0.026, 0.022, 0.024][index]) % lane.cycle
    lane.element.scrollLeft = lane.offset
  }
  frame = requestAnimationFrame(advance)
}
function measureLanes() {
  if (!root.value) return
  lanes = [...root.value.querySelectorAll('.learning-goal-starter-lane')].map(element => ({
    element,
    cycle: element.firstElementChild.getBoundingClientRect().width / (reducedMotion.value ? 1 : 2),
    viewportWidth: element.clientWidth,
    offset: element.scrollLeft,
    pauseUntil: 0,
  }))
  startRotation()
}
function hoverRow(index, event, leaving = false) {
  const target = leaving ? event.relatedTarget : event.target
  const button = target instanceof Element ? target.closest('button') : null
  if (button && event.currentTarget.contains(button)) hoveredRows.add(index)
  else {
    if (hoveredRows.has(index) && lanes[index]) lanes[index].offset = lanes[index].element.scrollLeft
    hoveredRows.delete(index)
  }
}
function focusRow(index, paused) {
  if (paused) focusedRows.add(index)
  else {
    if (lanes[index]) lanes[index].offset = lanes[index].element.scrollLeft
    focusedRows.delete(index)
  }
}
function pauseForWheel(index) {
  if (lanes[index]) lanes[index].pauseUntil = performance.now() + 1200
}
watch(rotating, startRotation)
watch(reducedMotion, async () => { await nextTick(); measureLanes() })
watch(() => props.modelValue, resizeInput, { flush: 'post' })
function syncVisibility() { pageVisible.value = !document.hidden }
function syncMotion() { reducedMotion.value = media.matches }

function resizeInput() {
  const element = input.value
  if (!element) return
  const style = getComputedStyle(element)
  const minHeight = parseFloat(style.minHeight)
  const maxHeight = parseFloat(style.maxHeight)
  element.style.height = 'auto'
  const contentHeight = element.scrollHeight
  element.style.height = `${Math.min(Math.max(contentHeight, minHeight), maxHeight)}px`
  element.style.overflowY = contentHeight > maxHeight ? 'auto' : 'hidden'
}

async function choose(example) {
  if (props.disabled) return
  emit('update:modelValue', example.name)
  await nextTick()
  input.value?.focus()
}
function submit() {
  if (!props.disabled && props.modelValue.trim()) emit('submit')
}
function handleEnter(event) {
  if (event.isComposing || event.keyCode === 229 || event.shiftKey) return
  event.preventDefault()
  submit()
}

onMounted(() => {
  media = window.matchMedia('(prefers-reduced-motion: reduce)')
  syncMotion()
  syncVisibility()
  media.addEventListener('change', syncMotion)
  document.addEventListener('visibilitychange', syncVisibility)
  observer = new IntersectionObserver(entries => { visible.value = entries[0]?.isIntersecting || false }, { threshold: 0.5 })
  observer.observe(root.value)
  resizeObserver = new ResizeObserver(() => { resizeInput(); measureLanes() })
  resizeObserver.observe(root.value)
  resizeInput()
  measureLanes()
})
onBeforeUnmount(() => {
  stopRotation()
  clearTimeout(placeholderTimer)
  observer?.disconnect()
  resizeObserver?.disconnect()
  media?.removeEventListener('change', syncMotion)
  document.removeEventListener('visibilitychange', syncVisibility)
})
</script>

<template>
  <section ref="root" class="learning-goal-starter" aria-labelledby="learning-goal-starter-label">
    <div class="learning-goal-starter-heading">
      <span v-if="brandAvailable" class="learning-goal-starter-brand-mark" role="img" aria-label="Reviva">
        <img src="/logo.png" width="80" height="80" alt="" draggable="false" @error="brandAvailable = false" />
      </span>
      <h2 id="learning-goal-starter-label">接下来，<span class="learning-goal-starter-title-accent">想学点什么？</span></h2>
    </div>

    <p id="learning-goal-starter-help">写下一个问题，或选个感兴趣的方向。</p>
    <form class="learning-goal-starter-form" @submit.prevent="submit">
      <textarea id="learning-goal-starter-input" ref="input" :value="modelValue" rows="2" maxlength="160"
        aria-labelledby="learning-goal-starter-label" aria-describedby="learning-goal-starter-help learning-goal-starter-shortcut"
        :placeholder="focused ? '写下你的学习目标…' : placeholderText" :disabled="disabled"
        :class="{ 'learning-goal-starter-placeholder-fading': placeholderFading }"
        @input="emit('update:modelValue', $event.target.value)" @keydown.enter="handleEnter" @focus="focused = true" @blur="focused = false" />
      <div class="learning-goal-starter-footer">
        <span id="learning-goal-starter-shortcut" class="learning-goal-starter-shortcut">Enter 开始 · Shift + Enter 换行</span>
        <button type="submit" class="learning-page-button learning-page-button-primary" :disabled="disabled || !modelValue.trim()">
          <span>开始规划</span><i class="ri-arrow-right-line" aria-hidden="true" />
        </button>
      </div>
    </form>
    <div class="learning-goal-starter-suggestions">
      <div class="learning-goal-starter-examples" role="group" aria-label="学习目标输入示例">
        <div v-for="(row, rowIndex) in exampleRows" :key="rowIndex" class="learning-goal-starter-lane"
          @mouseover="hoverRow(rowIndex, $event)" @mouseout="hoverRow(rowIndex, $event, true)"
          @focusin="focusRow(rowIndex, true)" @focusout="focusRow(rowIndex, $event.currentTarget.contains($event.relatedTarget))"
          @wheel.passive="pauseForWheel(rowIndex)">
          <div class="learning-goal-starter-track">
            <div v-for="copy in (reducedMotion ? 1 : 2)" :key="copy" class="learning-goal-starter-example-set" :aria-hidden="copy === 2 ? true : undefined">
              <button v-for="example in row" :key="example.name" type="button" :disabled="disabled" :tabindex="copy === 2 ? -1 : undefined"
                :title="example.name" :aria-pressed="modelValue.trim() === example.name"
                @mousedown="event => { if (copy === 2) event.preventDefault() }" @click="choose(example)">
                <span>{{ example.label }}</span>
                <i class="learning-goal-starter-example-arrow" :class="modelValue.trim() === example.name ? 'ri-check-line' : 'ri-arrow-right-up-line'" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
