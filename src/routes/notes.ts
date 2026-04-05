import { Router } from 'express';
import { getNotes, addNote, updateNote, deleteNote } from '../controllers/noteController';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.get('/:code/notes', getNotes);
router.post('/:code/notes', addNote);
router.put('/:code/notes/:noteId', updateNote);
router.delete('/:code/notes/:noteId', deleteNote);

export default router;
