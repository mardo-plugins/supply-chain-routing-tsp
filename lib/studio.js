export function escapeText(value) {
  return String(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/gu, '\ufffd')
    .replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'}[c]))
}

function activeBlock(doc, languages, limit) {
  const cursor = doc.selection()[0]
  const blocks = doc.codeBlocks().filter(b => typeof b.lang === 'string' && languages.includes(b.lang.toLowerCase()))
  const block = blocks.find(b => b.at[0] <= cursor && cursor < b.at[1]) ||
    blocks.find(b => b.at[1] === cursor) || (blocks.length === 1 && blocks[0])
  if (!block) throw new Error('Place the cursor inside a ' + languages.join(', ') + ' code block.')
  if (block.at[1] - block.at[0] > limit + 256) throw new Error('This block is too large. Limit it to ' + limit + ' characters.')
  // Accept both fenced ranges and body-only ranges. Preserve native UTF-16 offsets.
  const lines = doc.readText({range: block.at}).trim().split(/\r\n?|\n/)
  if (/^(?:`{3,}|~{3,})/.test(lines[0])) lines.shift()
  if (lines.length && /^(?:`{3,}|~{3,})$/.test(lines[lines.length - 1].trim())) lines.pop()
  return {source: lines.join('\n'), language: block.lang.toLowerCase()}
}

function panel(title, images, report) {
  // Static content. Native scrolling needs no DOM updates or event listeners.
  return '<section style="box-sizing:border-box;width:min(900px,86vw);max-height:80vh;overflow:auto;padding:18px;color:var(--mardo-text);font:14px var(--mardo-font)">' +
    '<h2 style="margin:0 0 14px;font-size:18px">' + escapeText(title) + '</h2>' +
    images.map(svg => '<div style="width:100%;margin-bottom:14px;overflow-x:auto;border-radius:12px">' +
      svg.replace('<svg ', '<svg style="display:block;width:100%;min-width:620px;height:auto" ') + '</div>').join('') +
    '<pre style="font:13px/1.6 var(--mardo-mono);white-space:pre-wrap;overflow-wrap:anywhere">' + escapeText(report) + '</pre></section>'
}

// Keep potentially long solves off render and resume on a session alarm. A newer
// request or a document edit invalidates both the generator and its output.
export function studio({mardo, doc}, spec) {
  let scene = [], job = null, serial = 0, revision, alarm = 0
  const clear = () => { job = null; scene = []; serial++ }
  function windowId() {
    const info = mardo.editorInfo({editor: doc.id})
    if (!info || mardo.editorInfo({editor: doc.id})?.capped) return null
    return info.window
  }
  function show(content) {
    if (revision !== doc.version) return clear()
    const window = windowId()
    job = null
    scene = window ? [{id: spec.id + '-' + serial, at: {window, place: 'modal'}, ...content}] : []
  }
  function notice(text) { show({kind: 'text', text: spec.title + ' · ' + text}) }
  async function resume() {
    const generation = serial
    try {
      if (!windowId() || revision !== doc.version) return clear()
      const start = Date.now()
      do {
        const step = job.next()
        if (step.done) {
          job = null
          const {copy, images, report} = step.value
          if (copy === undefined) show({kind: 'html', html: panel(spec.title, images, report)})
          else {
            const ok = await mardo.clipboard({mode: 'write', text: copy})
            if (generation === serial) notice(ok ? 'Copied to clipboard.' : 'Clipboard write failed.')
          }
          return
        }
      } while (Date.now() - start < 10)
      scene = [{id: spec.id + '-resume-' + (++alarm), kind: 'alarm', at: {scope: 'session'}, time: Date.now() + 1}]
    } catch (error) {
      if (generation === serial) notice(error.message || 'Unable to process this block.')
    }
  }
  return {
    on: {
      command({command, editor}) {
        if ((editor && editor !== doc.id) || !spec.commands.includes(command)) return
        clear()
        if (!windowId()) return
        revision = doc.version
        try {
          const block = activeBlock(doc, spec.languages, spec.limit)
          job = spec.compute(block, command)
          return resume()
        } catch (error) { notice(error.message) }
      },
      alarm({id}) { if (job && id === scene[0]?.id) return resume() },
      dismiss({id}) { if (scene[0]?.id === id) clear() },
      pause() { if (revision !== doc.version || !windowId()) clear() }
    },
    onRender() { return scene.length && (revision !== doc.version || !windowId()) ? [] : scene },
    onUnload: clear
  }
}
