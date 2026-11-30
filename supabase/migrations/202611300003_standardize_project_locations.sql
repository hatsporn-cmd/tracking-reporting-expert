-- Keep canonical project locations in English; the React i18n dictionary renders Thai when selected.
update public.projects
set location = case id
  when 'PJ00888' then 'Bangkok Metropolis'
  when 'PJ00459' then 'Bangpo · Bangkok Metropolis'
  when 'PJ00442' then 'Pathum Wan · Bangkok Metropolis'
  when 'PJ00446' then 'Lat Phrao · Bangkok Metropolis'
  else location
end
where id in ('PJ00888', 'PJ00459', 'PJ00442', 'PJ00446');
