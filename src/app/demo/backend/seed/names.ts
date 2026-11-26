export const MALE_FIRST_NAMES = [
  'Mohamed', 'Ahmed', 'Ali', 'Youssef', 'Amine', 'Karim', 'Sami', 'Mehdi', 'Hamza', 'Walid', 'Nizar', 'Anis',
  'Bilel', 'Firas', 'Hichem', 'Imed', 'Khaled', 'Lotfi', 'Marwen', 'Mourad', 'Nabil', 'Omar', 'Rami', 'Riadh',
  'Slim', 'Tarek', 'Wassim', 'Yassine', 'Zied', 'Skander', 'Adam', 'Iyed', 'Aziz', 'Habib', 'Moncef', 'Hédi',
  'Chokri', 'Fethi', 'Mounir', 'Raouf', 'Elyes', 'Ghassen', 'Haythem', 'Malek', 'Rayen', 'Taha', 'Yahia', 'Seifeddine',
] as const;

export const FEMALE_FIRST_NAMES = [
  'Amira', 'Sarra', 'Ines', 'Mariem', 'Nour', 'Rim', 'Salma', 'Yasmine', 'Asma', 'Emna', 'Fatma', 'Hela', 'Imen',
  'Khadija', 'Leila', 'Manel', 'Meriem', 'Nadia', 'Olfa', 'Rania', 'Sana', 'Sonia', 'Wafa', 'Zeineb', 'Aya',
  'Eya', 'Farah', 'Hiba', 'Jihen', 'Lina', 'Malak', 'Nesrine', 'Rahma', 'Samar', 'Sirine', 'Syrine', 'Hajer',
  'Dorra', 'Chaima', 'Kaouther', 'Mouna', 'Najet', 'Saida', 'Souad', 'Zohra', 'Mabrouka', 'Habiba', 'Ons',
] as const;

export const LAST_NAMES = [
  'Ben Ali', 'Trabelsi', 'Gharbi', 'Hammami', 'Jebali', 'Mansouri', 'Ayari', 'Bouazizi', 'Chaabane', 'Dridi',
  'Ferchichi', 'Guesmi', 'Hamdi', 'Jaziri', 'Khelifi', 'Laabidi', 'Mejri', 'Nasri', 'Ouertani', 'Riahi', 'Saidi',
  'Slimani', 'Tlili', 'Zouari', 'Ben Salah', 'Ben Youssef', 'Ben Amor', 'Ben Hassen', 'Bouslama', 'Chebbi',
  'Daoud', 'Essid', 'Fourati', 'Ghanmi', 'Haddad', 'Jlassi', 'Karray', 'Kchaou', 'Masmoudi', 'Mzoughi',
  'Naceur', 'Rekik', 'Sassi', 'Sellami', 'Toumi', 'Zribi', 'Baccouche', 'Belhaj', 'Ben Romdhane', 'Bouzid',
  'Charfi', 'Elloumi', 'Feki', 'Gargouri', 'Hachicha', 'Kammoun', 'Mahjoub', 'Abid', 'Brahmi', 'Kefi',
] as const;

export const NEIGHBOURHOODS = [
  { street: 'Rue du Lac Léman', area: 'Les Berges du Lac', city: 'Tunis', code: '1053' },
  { street: 'Avenue Hédi Nouira', area: 'Ennasr 2', city: 'Ariana', code: '2037' },
  { street: 'Rue Ibn Khaldoun', area: 'El Menzah 6', city: 'Ariana', code: '2091' },
  { street: 'Avenue de Carthage', area: 'Centre-ville', city: 'Tunis', code: '1001' },
  { street: 'Rue des Jasmins', area: 'La Marsa', city: 'Tunis', code: '2070' },
  { street: 'Avenue Habib Bourguiba', area: 'Le Bardo', city: 'Tunis', code: '2000' },
  { street: 'Rue de Palestine', area: 'Lafayette', city: 'Tunis', code: '1002' },
  { street: 'Avenue de l’Environnement', area: 'Manouba', city: 'Manouba', code: '2010' },
  { street: 'Rue Tahar Sfar', area: 'Mutuelleville', city: 'Tunis', code: '1082' },
  { street: 'Avenue Taïeb Mhiri', area: 'Ben Arous', city: 'Ben Arous', code: '2013' },
  { street: 'Rue El Moez', area: 'Cité El Khadra', city: 'Tunis', code: '1003' },
  { street: 'Rue de Mars', area: 'Carthage', city: 'Tunis', code: '2016' },
  { street: 'Avenue Mongi Slim', area: 'El Manar 2', city: 'Tunis', code: '2092' },
  { street: 'Rue de l’Indépendance', area: 'Raoued', city: 'Ariana', code: '2056' },
  { street: 'Avenue de la Liberté', area: 'Mégrine', city: 'Ben Arous', code: '2033' },
] as const;

export const EMAIL_DOMAINS = ['gmail.com', 'yahoo.fr', 'hotmail.com', 'outlook.fr', 'topnet.tn', 'gnet.tn'] as const;

/** Relationship labels for OmniCare bookings made by a family member. */
export const RELATIONSHIPS = ['Enfant', 'Conjoint(e)', 'Parent'] as const;
