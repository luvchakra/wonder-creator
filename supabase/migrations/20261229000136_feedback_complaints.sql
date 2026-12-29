-- Feedback / complaints (Kunal, 29 Dec 2026: "make it feedback/complaints … add an option for complaints"). docs/feedback.md.
-- One more kind; every row already stored still fits.
alter table public.app_feedback drop constraint app_feedback_kind_check;
alter table public.app_feedback add constraint app_feedback_kind_check check (kind in ('feature', 'how_it_works', 'idea', 'issue', 'complaint', 'comment'));
