// routes/donationLedgerRoutes.js
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/donationLedgerController');
const { authenticate, authorize } = require('../middleware/auth');

const canManageDonations = [authenticate, authorize('admin', 'accountant')];

router.get('/ledger', ...canManageDonations, ctrl.init, ctrl.getLedger);
router.post('/ledger', ...canManageDonations, ctrl.init, ctrl.createLedgerEntry);
router.post('/donations', ...canManageDonations, ctrl.init, ctrl.createDonation);
router.get('/donations/:id/receipt.pdf', ...canManageDonations, ctrl.init, ctrl.downloadDonationReceiptPdf);

module.exports = router;

