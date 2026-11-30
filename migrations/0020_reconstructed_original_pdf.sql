-- 0020: store the original PDF link directly on each reconstructed paper.
-- The first version joined papers on a naive SUBSTR(paper_code, -5), which
-- missed 36 papers: hyphenated Commerce codes (papers table is
-- de-hyphenated), variant suffixes (-A/-B/-C/-S/-arts after the year),
-- codes without a year suffix, and the BNG1D -> BNGIDC rename. The correct
-- link is now resolved once (normalised code + year + title/file_key for
-- split papers) and stored here, so the admin page reads it directly.
-- 4 papers have no original in the papers table at all (BNGDSM252-2025,
-- BNGDSM302T-2025, BOTDSM302T-2025, ZOODSM302T-2025) and keep NULL.
ALTER TABLE reconstructed_papers ADD COLUMN original_pdf_url TEXT;
