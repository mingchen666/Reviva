export function buildNoteFolderOptions(folders, selectedId) {
  const options = [{ value: '', label: '笔记根目录', name: '笔记根目录', ancestors: [], depth: 0 }]
  const byId = new Map(folders.map(folder => [folder.id, folder]))
  const children = new Map()
  for (const folder of folders) {
    const parentId = byId.has(folder.parent_id) ? folder.parent_id : ''
    if (!children.has(parentId)) children.set(parentId, [])
    children.get(parentId).push(folder)
  }

  const seen = new Set()
  function appendBranch(folder, depth, parentValue = '') {
    if (seen.has(folder.id)) return
    seen.add(folder.id)
    const path = folder.path || folder.name || '未命名目录'
    const segments = folder.chain?.length ? folder.chain.map(item => item.name) : path.split('/')
    options.push({
      value: folder.id,
      label: path,
      searchText: segments.join(' / '),
      name: folder.name || segments.at(-1),
      ancestors: segments.slice(0, -1),
      depth,
      parentValue,
    })
    for (const child of children.get(folder.id) || []) appendBranch(child, depth + 1, folder.id)
  }
  for (const folder of children.get('') || []) appendBranch(folder, 1)
  for (const folder of folders) appendBranch(folder, 1)

  if (selectedId && !seen.has(selectedId)) {
    options.push({ value: selectedId, label: '原目录不可用，请重新选择', name: '原目录不可用', ancestors: [], depth: 0, disabled: true })
  }
  return options
}
