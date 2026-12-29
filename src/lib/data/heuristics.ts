// General knowledge about customer exports, fixed before any sample data existed; not adjusted to the data.

// Compared after trimming and lower-casing.
export const EMPTY_TOKENS = ['', 'n/a', 'na', 'null', 'none', 'nil', '-', '--', '?', 'tbd', 'unknown'];

// Header synonyms per target field, in normalised form: lower case, words separated by one space.
export const SYNONYMS = {
	external_id: [
		'id',
		'external id',
		'customer id',
		'client id',
		'account id',
		'record id',
		'user id',
		'member id',
		'customer number',
		'client number',
		'account number',
		'customer no',
		'account no',
		'ref',
		'reference',
		'customer ref',
		'uid',
		'key'
	],
	first_name: ['first name', 'firstname', 'given name', 'givenname', 'forename', 'fname'],
	last_name: ['last name', 'lastname', 'surname', 'family name', 'familyname', 'lname'],
	email: [
		'email',
		'e mail',
		'email address',
		'e mail address',
		'mail',
		'contact email',
		'primary email'
	],
	company: [
		'company',
		'company name',
		'organisation',
		'organization',
		'org',
		'org name',
		'business',
		'business name',
		'employer',
		'account name',
		'firm'
	],
	plan: [
		'plan',
		'plan name',
		'tier',
		'package',
		'subscription',
		'subscription plan',
		'product',
		'level'
	],
	monthly_fee_cents: [
		'monthly fee',
		'fee',
		'price',
		'monthly price',
		'amount',
		'monthly amount',
		'mrr',
		'rate',
		'monthly rate',
		'cost',
		'monthly cost',
		'charge'
	],
	storage_mb: [
		'storage',
		'storage limit',
		'storage quota',
		'quota',
		'disk',
		'disk quota',
		'disk space',
		'capacity'
	],
	start_date: [
		'start date',
		'start',
		'started',
		'signup date',
		'sign up date',
		'signed up',
		'joined',
		'join date',
		'date joined',
		'created',
		'created at',
		'contract start',
		'effective date',
		'since'
	],
	country: ['country', 'country code', 'country name', 'nation']
};

// Bare "first" and "last" are in no list: "last login", "last updated" and the like are common columns.
export const FULL_NAME_SYNONYMS = [
	'name',
	'full name',
	'fullname',
	'customer name',
	'client name',
	'contact name',
	'contact person',
	'account holder'
];

// per: how many target units (cents or megabytes) one of this unit is.
export const UNITS = [
	{ unit: 'usd', family: 'money', per: 100 },
	{ unit: 'dollars', family: 'money', per: 100 },
	{ unit: 'dollar', family: 'money', per: 100 },
	{ unit: 'cents', family: 'money', per: 1 },
	{ unit: 'cent', family: 'money', per: 1 },
	{ unit: 'mb', family: 'storage', per: 1 },
	{ unit: 'gb', family: 'storage', per: 1024 },
	{ unit: 'tb', family: 'storage', per: 1048576 }
];

export const DEFAULT_UNIT = { money: 'usd', storage: 'gb' };

// Keys are compared after trimming, lower-casing, removing "." and collapsing spaces.
export const LOOKUPS = {
	plan: {
		starter: 'starter',
		start: 'starter',
		basic: 'starter',
		free: 'starter',
		lite: 'starter',
		team: 'team',
		teams: 'team',
		pro: 'team',
		professional: 'team',
		business: 'team',
		standard: 'team',
		plus: 'team',
		enterprise: 'enterprise',
		ent: 'enterprise',
		corporate: 'enterprise',
		corp: 'enterprise'
	},
	country: {
		us: 'US',
		usa: 'US',
		'united states': 'US',
		'united states of america': 'US',
		america: 'US',
		ca: 'CA',
		canada: 'CA',
		gb: 'GB',
		uk: 'GB',
		'united kingdom': 'GB',
		'great britain': 'GB',
		britain: 'GB',
		england: 'GB',
		de: 'DE',
		germany: 'DE',
		deutschland: 'DE',
		fr: 'FR',
		france: 'FR',
		nl: 'NL',
		netherlands: 'NL',
		'the netherlands': 'NL',
		holland: 'NL',
		jp: 'JP',
		japan: 'JP',
		br: 'BR',
		brazil: 'BR',
		brasil: 'BR',
		es: 'ES',
		spain: 'ES',
		it: 'IT',
		italy: 'IT',
		au: 'AU',
		australia: 'AU',
		in: 'IN',
		india: 'IN',
		mx: 'MX',
		mexico: 'MX',
		ie: 'IE',
		ireland: 'IE',
		se: 'SE',
		sweden: 'SE',
		ch: 'CH',
		switzerland: 'CH'
	}
};

export const MONTHS = {
	jan: 1,
	feb: 2,
	mar: 3,
	apr: 4,
	may: 5,
	jun: 6,
	jul: 7,
	aug: 8,
	sep: 9,
	sept: 9,
	oct: 10,
	nov: 11,
	dec: 12,
	january: 1,
	february: 2,
	march: 3,
	april: 4,
	june: 6,
	july: 7,
	august: 8,
	september: 9,
	october: 10,
	november: 11,
	december: 12
};

export const PATTERNS = {
	email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
	dateIso: /^(\d{4})-(\d{2})-(\d{2})(T.*)?$/,
	dateNumeric: /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/,
	dateMonthFirst: /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$/,
	dateDayFirst: /^(\d{1,2}) ([A-Za-z]{3,9})\.? (\d{4})$/,
	amount: /^(\$)? ?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))? ?([A-Za-z]+)?$/
};

// A column is taken on value evidence when at least num in den of its filled cells match.
export const VALUE_SHARE = { num: 4, den: 5 };
