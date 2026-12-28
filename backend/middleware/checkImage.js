// Chỉ nhận ảnh JPG, PNG, WEBP, AVIF, GIF: đuôi tệp phải khớp với nội dung thật
const fs = require('node:fs');
const path = require('node:path');

const ascii = (head, from, to) => head.toString('latin1', from, to);
const CHECKS = {
  '.png': (h) => h.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
  '.jpg': (h) => h.subarray(0, 3).toString('hex') === 'ffd8ff',
  '.jpeg': (h) => h.subarray(0, 3).toString('hex') === 'ffd8ff',
  '.gif': (h) => ascii(h, 0, 4) === 'GIF8',
  '.webp': (h) => ascii(h, 0, 4) === 'RIFF' && ascii(h, 8, 12) === 'WEBP',
  '.avif': (h) => ascii(h, 4, 8) === 'ftyp' && ['avif', 'avis', 'mif1'].includes(ascii(h, 8, 12))
};

function isImage(file) {
  const check = CHECKS[path.extname(file.filename).toLowerCase()];
  if (!check) return false;
  const head = Buffer.alloc(12);
  const fd = fs.openSync(file.path, 'r');
  fs.readSync(fd, head, 0, 12, 0);
  fs.closeSync(fd);
  return check(head);
}

module.exports = (req, res, next) => {
  if (req.file && !isImage(req.file)) {
    fs.unlinkSync(req.file.path);
    return res.status(400).json({ message: 'Chỉ chấp nhận ảnh JPG, PNG, WEBP, AVIF hoặc GIF.' });
  }
  next();
};
