create table if not exists municipalities (
    id          integer primary key,
    ibge        integer not null unique,
    name        text not null,
    region_id   integer not null,
    region      text not null,
    macroregion text not null,
    latitude    real not null,
    longitude   real not null,
    altitude    real not null,
    area        real not null,
    population  integer not null
);

-- Only weeks with cases. `notified` comes from InfoDengue and `probable` from the federal records, which take longer.
create table if not exists dengue_weekly (
    municipality integer not null references municipalities,
    week         date not null,
    notified     integer not null,
    probable     integer not null,
    primary key (municipality, week)
);

-- What InfoDengue said about the newest weeks each time we asked. Nobody else keeps this, and with time it shows
-- how much each city's count grows after the first look.
create table if not exists dengue_first_looks (
    seen_on      date not null,
    municipality integer not null references municipalities,
    week         date not null,
    notified     integer not null,
    primary key (seen_on, municipality, week)
);

-- Every forecast stays as it was published, so that it can be judged later. `level` is a municipality or a region.
-- The columns `from_` say what raised or lowered the chance, in log-odds against an average week and place.
create table if not exists forecasts (
    level             text not null check (level in ('municipality', 'region')),
    id                integer not null,
    last_week         date not null,
    chance            real not null check (chance between 0 and 1),
    already           boolean not null,
    cases             integer not null,
    from_own_cases    real not null,
    from_surroundings real not null,
    from_season       real not null,
    from_history      real not null,
    from_place        real not null,
    made_at           timestamptz not null default now(),
    primary key (level, id, last_week)
);

create table if not exists respiratory_weekly (
    municipality   integer not null references municipalities,
    week           date not null,
    virus          text not null,
    cases          integer not null,
    intensive_care integer not null,
    deaths         integer not null,
    primary key (municipality, week, virus)
);

-- By macroregion and year. Any finer, and the few cases could point to a person.
create table if not exists mpox_yearly (
    macroregion text not null,
    year        smallint not null,
    confirmed   integer not null,
    primary key (macroregion, year)
);

create table if not exists loads (
    id        integer generated always as identity primary key,
    loaded_at timestamptz not null default now(),
    last_week date not null,
    changed   integer not null
);
