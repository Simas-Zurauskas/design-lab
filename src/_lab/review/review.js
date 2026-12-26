/* ============================================================
   LAB CHROME — review: turns what a reviewer types on the Review
   page into one plain-text message that quotes the release's code.
   Nothing is sent from here: the reviewer copies it into an email
   or the team's usual tool, and a person reads it before anything
   is done with it. So a note is only ever text — it is never put
   into the page as markup, and characters that cannot be seen
   (which can hide an instruction for an agent) are written out.
   No server, works from file://. Loaded by review/review.html.
   ============================================================ */

(() => {
  // format and control characters, bidi marks and tag characters: shown as [U+200B]. A new line, a tab and the
  // joiner inside an emoji stay.
  const hidden = (/** @type {number} */ c) =>
    (c < 0x20 && c !== 0x0a && c !== 0x09) ||
    (c >= 0x7f && c <= 0x9f) ||
    c === 0xad ||
    c === 0x61c ||
    c === 0x200b ||
    c === 0x200c ||
    c === 0x200e ||
    c === 0x200f ||
    (c >= 0x2028 && c <= 0x202e) ||
    (c >= 0x2060 && c <= 0x206f) ||
    c === 0xfeff ||
    (c >= 0xe0000 && c <= 0xe007f);
  const plain = (/** @type {string} */ text) =>
    [...text.replace(/\r\n?/g, '\n')]
      .map((ch) => (hidden(ch.codePointAt(0) ?? 0) ? `[U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}]` : ch))
      .join('');

  for (const form of document.querySelectorAll('form[data-lab-answer]')) {
    if (!(form instanceof HTMLFormElement)) continue;
    const output = form.querySelector('output');
    const status = form.querySelector('[data-lab-answer-status]');
    if (!output || !status) continue;
    const { release, code } = form.dataset;

    const message = () => {
      const notes = [...form.querySelectorAll('textarea')].flatMap((field) => {
        const text = plain(field.value).trim();
        return text ? [`${field.dataset.screen || 'Anything else'}:\n${text}`] : [];
      });
      const onScreens = [...form.querySelectorAll('textarea')].some((field) => field.dataset.screen && field.value.trim());
      const approve = new FormData(form).get('answer') === 'approve';
      const first = approve
        ? `I approve the release “${release}” (code ${code})${onScreens ? ', except the screens with notes below' : ''}.`
        : `I am asking for changes to the release “${release}” (code ${code}).`;
      return [first, ...notes].join('\n\n');
    };

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = message();
      output.textContent = text; // text, never markup
      try {
        await navigator.clipboard.writeText(text);
        status.textContent = 'Copied. Paste it into an email or a message to your designer.';
      } catch {
        // no clipboard from file://, or the browser asked and was refused: the text is there to select
        status.textContent = 'This browser did not allow copying. Select the text below and send it to your designer.';
      }
    });
    // an answer edited after copying: what is shown would no longer be what was typed
    form.addEventListener('input', () => {
      if (!output.textContent) return;
      output.textContent = '';
      status.textContent = 'Changed since you copied it. Copy the answer again.';
    });
  }
})();
