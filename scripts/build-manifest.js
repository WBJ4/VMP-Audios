const fs = require('fs');
const { execSync } = require('child_process');
const files = fs.readdirSync('audio').filter(f => /\.(wav|mp3|ogg)$/i.test(f));
const list = files.map(name => {
  let date = '';
  try {
    const out = execSync('git log --diff-filter=A --follow --format=%aI -- "audio/' + name + '"', { encoding: 'utf8' }).trim().split('\n');
    date = out[out.length - 1] || '';
  } catch (e) {}
  return { name, date };
});
list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
fs.writeFileSync('manifest.json', JSON.stringify(list, null, 2));
console.log('Found ' + list.length + ' files');
