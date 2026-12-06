-- 0024: AI Notes model picker (2026-12-06). Record which model the user
-- picked and which model actually generated the PDF, per generation.
-- requested_model: resolved picker id at insert time (e.g.
-- 'gemini-3.6-flash'). model: the id that actually produced the text,
-- set when the generation is marked done; it differs from
-- requested_model when the picked model failed and the chain fell back.
-- Pre-picker rows keep NULL in both columns.
ALTER TABLE ai_generations ADD COLUMN requested_model TEXT;
ALTER TABLE ai_generations ADD COLUMN model TEXT;
