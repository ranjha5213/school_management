const Document = require('../models/documentModel');
const path = require('path');
const fs = require('fs');

exports.listDocuments = async (req, res, next) => {
  const user = req.user;
  try {
    const rows = user.role === 'student'
      ? await Document.findByUser(user.id)
      : await Document.findAll();
    res.json(rows || []);
  } catch (err) {
    next(err);
  }
};

exports.uploadDocument = async (req, res, next) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded.' });
  }

  const { title } = req.body;
  const payload = {
    title: title?.trim() || req.file.originalname,
    file_name: req.file.filename,
    file_path: req.file.path,
    file_size: req.file.size,
    uploaded_by: req.user.id
  };

  try {
    const { lastID: documentId } = await Document.create(payload);
    res.status(201).json({ 
      success: true, 
      message: 'Document uploaded successfully.',
      documentId 
    });
  } catch (err) {
    fs.unlink(payload.file_path, () => {});
    next(err);
  }
};

exports.downloadDocument = async (req, res, next) => {
  const docId = req.params.id;
  const user = req.user;
  try {
    const doc = await Document.findById(docId);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Document not found.' });
    }

    // Students can only download their own documents
    if (user.role === 'student' && doc.uploaded_by !== user.id) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    const absolutePath = path.resolve(doc.file_path);
    if (!fs.existsSync(absolutePath)) {
      return res.status(404).json({ success: false, message: 'File missing from server storage.' });
    }

    res.download(absolutePath, doc.file_name);
  } catch (err) {
    next(err);
  }
};

exports.deleteDocument = async (req, res, next) => {
  const docId = req.params.id;
  try {
    const doc = await Document.findById(docId);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Document not found.' });
    }

    // Remove physical file from disk
    const absolutePath = path.resolve(doc.file_path);
    if (fs.existsSync(absolutePath)) {
      try {
        fs.unlinkSync(absolutePath);
      } catch (e) {
        console.error('Failed to unlink file:', e);
      }
    }

    await Document.remove(docId);
    res.json({ success: true, message: 'Document deleted successfully.' });
  } catch (err) {
    next(err);
  }
};

