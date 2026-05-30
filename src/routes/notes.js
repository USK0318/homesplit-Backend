const { Router } = require('express');
const { getNotes, addNote, updateNote, deleteNote } = require('../controllers/noteController');
const { authenticate } = require('../middleware/auth');

const router = Router();

router.use(authenticate);

router.get('/:code/notes', getNotes);
router.post('/:code/notes', addNote);
router.put('/:code/notes/:noteId', updateNote);
router.delete('/:code/notes/:noteId', deleteNote);

module.exports = router;
