// O histórico guarda apenas identificadores. O aviso mostra o nome do cartão, sem URLs.
const { createHash } = require('node:crypto')

module.exports = async function avisar(github, repo, resultados, html, anterior) {
  const rede = new Set()
  for (const [item, url] of html.matchAll(/\{n:"[^"]+",\s*u:"([^"]+)"[^}]*\}/g)) {
    if (/\bbadge\s*:\s*"rede"/.test(item)) rede.add(url)
  }
  const falhas = new Map()
  const estado = new Set()
  for (const { Name, Url, Code } of resultados) {
    if (rede.has(Url)) continue
    const id = createHash('sha256').update(Url).digest('hex')
    if (['404', '410'].includes(Code)) {
      falhas.set(id, Name + ' (' + Code + ')')
      estado.add(id)
    } else if (anterior?.includes(id) && !/^2\d\d$/.test(Code)) {
      // Uma queda temporária não comprova que o endereço voltou a funcionar.
      estado.add(id)
    }
  }
  const ids = [...estado]
  if (![...falhas.keys()].some(id => !anterior?.includes(id))) return ids

  const title = 'Links com erro 404 ou 410 na conferência semanal'
  const issues = github.rest.issues
  const lista = await github.paginate(issues.listForRepo, {
    ...repo, creator: 'github-actions[bot]', state: 'all', per_page: 100
  })
  const aviso = lista.find(i => !i.pull_request && i.title === title && i.user.login === 'github-actions[bot]')
  // Se o histórico expirar, a última edição evita repetir o mesmo aviso.
  const base = anterior ?? (aviso?.body || '').match(/[a-f0-9]{64}/g) ?? []
  const novos = [...falhas].filter(([id]) => !base.includes(id))
  if (novos.length) {
    const body = 'Confira os cartões que passaram a devolver erro nesta semana.\n\n' +
      novos.map(([, nome]) => '- ' + nome).join('\n') +
      '\n\nNenhum endereço foi removido.\n\n<!-- ' + ids.join(' ') + ' -->'
    if (aviso) {
      await issues.update({ ...repo, issue_number: aviso.number, body, state: 'open' })
    } else {
      await issues.create({ ...repo, title, body })
    }
  }
  return ids
}
