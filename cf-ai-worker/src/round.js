// Reads one round's raw SSE stream from env.AI.run(), forwarding reasoning/content deltas to `send` as they arrive and silently accumulating any
// tool_calls deltas (which stream in fragments: an id + name in one chunk, then the arguments built up piece by piece across several more,
// correlated by `index`) instead of forwarding them. Returns { finishedWithToolCalls, toolCalls, assistantContent, vetoed } once the round's
// stream ends, so the caller can decide whether to execute tools and start another round, or stop (the round already streamed its full answer
// to the client if it didn't call any tools). Kept apart from index.js so it can be tested on its own (test/hold.test.mjs).
//
// `opts`: hold (hold back the first words, see below), canNudge, normalize (repairs the accumulated tool calls), stallMs, hedge (a regex that
// matches an answer that admits doubt).
//
// Think and search BEFORE talking: in a round that can call tools, the first few words are held back. If a tool call follows, they were only an
// announcement ("let me check that…") and are thrown away, so the person sees the lookup and then the answer, not the announcement. Past
// HOLD_CHARS it is plainly an answer and streams as usual. `opts.canNudge` lets a hedging short answer be dropped too (the nudge round redoes it).
const HOLD_CHARS = 160;

export async function streamOneRound(upstream, send, quiet, tally, opts = {}) {
  const { normalize = a => a, stallMs = 30000, hedge = /$^/ } = opts;
  const reader = upstream.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const toolCallAcc = []; // sparse array indexed by the stream's own `index`
  let assistantContent = '';
  let sawToolCall = false;
  let finishReason = null;
  let held = '', holding = !!opts.hold, vetoed = false;

  let stalled = false;
  while (true) {
    // If the upstream goes quiet mid-answer (it occasionally does), give up on
    // it here instead of leaving the viewer staring at a half-written reply
    // until the browser's own watchdog fires.
    let stallTimer;
    const stall = new Promise(resolve => { stallTimer = setTimeout(() => resolve({ stalled: true }), stallMs); });
    const got = await Promise.race([reader.read(), stall]);
    clearTimeout(stallTimer);
    if (got.stalled) { stalled = true; try { await reader.cancel(); } catch {} break; }
    const { done, value } = got;
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      // `quiet` callers (the one suite's assistant) never show the model's reasoning, so it is dropped before it is even parsed: a long
      // reasoning stream used to burn the Worker's whole CPU budget ("Worker exceeded CPU time limit") and cut the answer off mid-sentence
      if (quiet && payload.includes('"reasoning') && !payload.includes('"content"') && !payload.includes('tool_calls') && !payload.includes('finish_reason":"')) { tally.outChars += payload.length * 0.5; continue; }
      let evt;
      try { evt = JSON.parse(payload); } catch { continue; }
      if (evt.usage) tally.usage = evt.usage;
      const choice = evt.choices && evt.choices[0];
      if (!choice) continue;
      if (choice.finish_reason) finishReason = choice.finish_reason;
      const delta = choice.delta || {};

      if (delta.tool_calls) {
        sawToolCall = true;
        if (holding) { assistantContent = assistantContent.slice(0, assistantContent.length - held.length); held = ''; holding = false; }   // it was an announcement: drop it
        for (const tc of delta.tool_calls) {
          let idx = tc.index || 0;
          // Some responses reuse index 0 for every parallel call. A fresh id on a
          // slot that already has a different one means it's really a new call;
          // without this their arguments were glued together into invalid JSON.
          if (tc.id && toolCallAcc[idx] && toolCallAcc[idx].id && toolCallAcc[idx].id !== tc.id) idx = toolCallAcc.length;
          if (!toolCallAcc[idx]) toolCallAcc[idx] = { id: '', name: '', arguments: '' };
          if (tc.id) toolCallAcc[idx].id = tc.id;
          if (tc.extra_content) toolCallAcc[idx].extra = tc.extra_content;   // Gemini's thought signature: it has to go back with the call
          if (tc.function) {
            if (tc.function.name) toolCallAcc[idx].name = tc.function.name;
            if (tc.function.arguments) { toolCallAcc[idx].arguments += tc.function.arguments; tally.outChars += tc.function.arguments.length; }
          }
        }
        continue;
      }

      // Field name varies by backend — normalize both to reasoning_content,
      // the only name ai.html's client-side parser looks for.
      const reasoning = delta.reasoning_content || delta.reasoning;
      if (reasoning) { tally.outChars += reasoning.length; send({ choices: [{ delta: { reasoning_content: reasoning } }] }); }
      if (delta.content) {
        tally.outChars += delta.content.length;
        assistantContent += delta.content;
        if (holding) {
          held += delta.content;
          if (held.length > HOLD_CHARS) { send({ choices: [{ delta: { content: held } }] }); held = ''; holding = false; }
        } else send({ choices: [{ delta: { content: delta.content } }] });
      }
    }
  }

  const finishedWithToolCalls = sawToolCall && toolCallAcc.length > 0;
  if (held) {
    // a short answer that was held back: show it, unless it only hedges and the caller is going to make the model check it
    if (opts.canNudge && !finishedWithToolCalls && hedge.test(assistantContent)) vetoed = true;
    else send({ choices: [{ delta: { content: held } }] });
    held = '';
  }
  // Harmless to the browser (it ignores events it doesn't know) but lets us
  // see in a raw response why a reply ended: 'stop' / 'tool_calls' are normal,
  // anything else (length, null, stalled) is a truncated answer.
  send({ meta: { finish: finishReason, stalled, chars: assistantContent.length } });
  // Ran out of max_tokens (finish_reason 'length') without calling a tool.
  // finish_reason never used to reach the client at all, so a response
  // that got cut off mid-sentence looked identical to a normal, complete
  // one — "the AI gets cut off sometimes, any idea why?" with nothing in
  // the UI hinting it was truncated rather than just... finished talking.
  // Two distinct cases:
  //  - no real answer text at all (the whole budget went to reasoning) —
  //    surface an apologetic placeholder instead of an empty bubble.
  //  - a partial answer that got cut off mid-thought — append a short,
  //    visibly different note so it's clear more was coming, instead of
  //    silently truncating like it used to.
  if (!finishedWithToolCalls && stalled) {
    const note = assistantContent
      ? '\n\n*(cut off. the connection to the model stalled. ask it to continue.)*'
      : '(the model stalled before answering. please try again.)';
    assistantContent += note;
    send({ choices: [{ delta: { content: note } }] });
  } else if (!finishedWithToolCalls && finishReason === 'length') {
    const note = assistantContent
      ? '\n\n*(cut off — hit the response length limit. ask it to continue.)*'
      : "(ran out of room to answer that — could you try rephrasing, or asking something more specific?)";
    assistantContent += note;
    send({ choices: [{ delta: { content: note } }] });
  }

  return {
    finishedWithToolCalls,
    toolCalls: normalize(toolCallAcc.filter(Boolean)),
    assistantContent,
    vetoed,
  };
}
