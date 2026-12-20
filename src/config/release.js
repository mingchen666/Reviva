import { getAppVersion } from '@/utils/tools'

const appVersion = getAppVersion()

export const RELEASE_CONFIG = {
  downloadUrl: 'https://pan.quark.cn/s/9cbc820db4ef',
  fallbackLabel: '夸克网盘下载',
  latestVersion: appVersion,
  releaseNotes: '当前发布通道用于在自动更新不可达时提供备用下载。',
  updateSources: [
    {
      id: 'reviva-website',
      type: 'manifest',
      name: 'Reviva 官网发布通道',
      url: 'https://www.reviva.cn/latest.json',
      downloadUrl: 'https://www.reviva.cn/download.html',
      canAutoDownload: false,
    },
    {
      id: 'reviva-github-releases',
      type: 'github',
      name: 'GitHub Releases',
      url: 'https://api.github.com/repos/mingchen666/Reviva/releases?per_page=20',
      downloadUrl: 'https://github.com/mingchen666/Reviva/releases/latest',
      canAutoDownload: false,
    },
    {
      id: 'reviva-quark',
      type: 'manual',
      name: '夸克网盘备用发布',
      version: appVersion,
      downloadUrl: 'https://pan.quark.cn/s/9cbc820db4ef',
      releaseNotes: '当前发布通道用于在自动更新不可达时提供备用下载。',
      canAutoDownload: false,
    },
  ],
}

export const versionChangelog = [
  { type: 'new', text: '新增学习空间 Beta：支持学习模式与复习模式，可从主题创建目标并规划知识路径' },
  { type: 'new', text: '新增无资料学习：AI 可整理学习需求、规划知识路径，并通过导师对话继续学习' },
  { type: 'new', text: '新增学习资料关联：支持 PDF、Office、文本文件、笔记、Wiki、知识库和已转写音视频' },
  { type: 'new', text: '新增知识点讲义、个人笔记、知识关系查看和导师提问' },
  { type: 'new', text: '新增复习小测：确认范围、生成单选或判断题、查看解析和回顾错题' },
  { type: 'new', text: '新增 Reviva 移动端 Android Beta 内测' },
  { type: 'new', text: '新增部分桌面端数据导出并导入移动端' },
  { type: 'improve', text: '优化导航栏 UI，支持顶部、底部、左侧栏、右侧栏切换和「更多」收纳' },
  { type: 'improve', text: '完善语音输入功能' },
  { type: 'new', text: '新增 i18n，目前支持中文 / 英文，默认中文' },
  { type: 'new', text: '新增 Reviva 基础使用统计' },
  { type: 'fix', text: '修复 dev 启动慢问题' },
  { type: 'improve', text: '优化其他已知问题' },
]
