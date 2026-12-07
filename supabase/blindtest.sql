-- Blind test : autorise le jeu 'blindtest' dans le classement (mêmes règles que les autres événements).
alter table app.score_events drop constraint if exists score_events_game_check;
alter table app.score_events add constraint score_events_game_check check (game in ('undercover', 'dle', 'blindtest'));
