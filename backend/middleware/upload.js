const multer = require('multer');
const path = require('path');
const fs = require('fs');

const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads');
const AVATARS_DIR = path.join(UPLOAD_ROOT, 'avatars');
const getUploadDir = (subdir) => path.join(process.env.UPLOADS_DIR || UPLOAD_ROOT, subdir);
const DOCUMENTS_DIR = getUploadDir('documents');

// Ensure directories exist
[UPLOAD_ROOT, AVATARS_DIR, DOCUMENTS_DIR].forEach((d) => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

// 1. Multer instance for Documents (enables `upload.single('file')`)
const docStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = getUploadDir('documents');
    fs.mkdir(dir, { recursive: true }, (err) => cb(err, dir));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.pdf';
    const uid = req.user?.id || 'anon';
    const ts = Date.now();
    cb(null, `doc-${uid}-${ts}${ext}`);
  },
});

const docFileFilter = (_req, file, cb) => {
  const ok = /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.mimetype);
  cb(ok ? null : new Error('Only PDF and image files allowed'), ok);
};

const upload = multer({
  storage: docStorage,
  fileFilter: docFileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
});

const homeworkStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = getUploadDir('homework');
    fs.mkdir(dir, { recursive: true }, (err) => cb(err, dir));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : '';
    cb(null, `homework-${req.user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${safeExt}`);
  },
});

const homeworkUpload = multer({
  storage: homeworkStorage,
  fileFilter: docFileFilter,
  limits: { fileSize: 20 * 1024 * 1024 },
}).single('attachment');

// 2. Avatar upload configuration (preserved for existing routes)
const avatarStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, AVATARS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    const uid = req.user?.id || 'anon';
    const ts = Date.now();
    cb(null, `u${uid}-${ts}${safeExt}`);
  },
});

const avatarFileFilter = (_req, file, cb) => {
  const ok = /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype);
  cb(ok ? null : new Error('Only image files (jpg, png, webp, gif) allowed'), ok);
};

const avatarUpload = multer({
  storage: avatarStorage,
  fileFilter: avatarFileFilter,
  limits: { fileSize: 3 * 1024 * 1024 }, // 3 MB
}).single('avatar');

// Attach avatar properties to the multer instance export for full backward compatibility
upload.avatarUpload = avatarUpload;
upload.AVATARS_DIR = AVATARS_DIR;
upload.homeworkUpload = homeworkUpload;

module.exports = upload;

