const { run, get, all } = require('../config/database');

const Document = {
  create: (data) =>
    run(
      `
      INSERT INTO documents (title, file_name, file_path, file_size, uploaded_by, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
      `,
      [data.title, data.file_name, data.file_path, data.file_size, data.uploaded_by]
    ),

  findAll: () =>
    all(`
      SELECT d.*, u.name as uploader_name, u.role as uploader_role 
      FROM documents d 
      LEFT JOIN users u ON d.uploaded_by = u.id
      ORDER BY d.created_at DESC
    `),

  findByUser: (userId) =>
    all(
      `
      SELECT d.*, u.name as uploader_name, u.role as uploader_role 
      FROM documents d 
      LEFT JOIN users u ON d.uploaded_by = u.id
      WHERE d.uploaded_by = ?
      ORDER BY d.created_at DESC
      `,
      [userId]
    ),

  findById: (id) => get(`SELECT * FROM documents WHERE id = ?`, [id]),

  remove: (id) => run(`DELETE FROM documents WHERE id = ?`, [id]),
};

module.exports = Document;

