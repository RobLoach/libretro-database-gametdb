const { test } = require('node:test')
const assert = require('node:assert')
const path = require('path')
const { cleanCompanies, cleanDescription, cleanLanguages, cleanTitle, datEntry, gameToEntry, getDat, getDatabase, getMetadataDat, getOutput, getSourceDat, matchDigital, matchSource, parseDat, readDB, renameGames, scanSerial, serialId, serialRegion } = require('..')

const fixture = path.join(__dirname, 'fixtures', 'wiitdb.xml')

test('cleanLanguages only changes language codes', () => {
	assert.strictEqual(cleanLanguages('DEAD SPACE (Europe) (EN,DE)'), 'DEAD SPACE (Europe) (En,De)')
	assert.strictEqual(cleanLanguages('ENDLESS OCEAN (USA) (EN)'), 'ENDLESS OCEAN (USA) (En)')
	assert.strictEqual(cleanLanguages('Game (USA) (EN,ZHCN)'), 'Game (USA) (En,Zh)')
	assert.strictEqual(cleanLanguages('Game (Europe) (SE,CZ,DK)'), 'Game (Europe) (Sv,Cs,Da)')
	assert.strictEqual(cleanLanguages('Game (Asia) (ZHCN,ZHTW)'), 'Game (Asia) (Zh)')
	assert.strictEqual(cleanLanguages('Game (USA) (DLC)'), 'Game (USA) (DLC)')
})

test('cleanCompanies separates companies with slashes', () => {
	assert.strictEqual(cleanCompanies('Namco, tri-Crescendo'), 'Namco / tri-Crescendo')
	assert.strictEqual(cleanCompanies('Beenox/Vicarious Visions'), 'Beenox / Vicarious Visions')
	assert.strictEqual(cleanCompanies('Take 2 Interactive / 2K Sports'), 'Take 2 Interactive / 2K Sports')
	assert.strictEqual(cleanCompanies('Bean/TFG/JJ, Bean'), 'Bean / TFG / JJ')
	assert.strictEqual(cleanCompanies('Nintendo'), 'Nintendo')
	assert.strictEqual(cleanCompanies('N/A'), undefined)
	assert.strictEqual(cleanCompanies(''), undefined)
	assert.strictEqual(cleanCompanies(undefined), undefined)
})

test('cleanCompanies keeps company suffixes and web addresses', () => {
	assert.strictEqual(cleanCompanies('HUDSON SOFT CO., LTD.'), 'HUDSON SOFT CO., LTD.')
	assert.strictEqual(cleanCompanies('Other Ocean Group, Inc., Nintendo'), 'Other Ocean Group, Inc. / Nintendo')
	assert.strictEqual(cleanCompanies('Coca-Cola (Japan) Company, Limited'), 'Coca-Cola (Japan) Company, Limited')
	assert.strictEqual(cleanCompanies('EnsenaSoft, S.A. de C.V.'), 'EnsenaSoft, S.A. de C.V.')
	assert.strictEqual(cleanCompanies('Activision, LLC/Raven'), 'Activision, LLC / Raven')
	assert.strictEqual(cleanCompanies('38,9_Degrees'), '38,9_Degrees')
	assert.strictEqual(cleanCompanies('Wiimm, wiimm.de/r/mkw/fun'), 'Wiimm / wiimm.de/r/mkw/fun')
})

test('cleanDescription puts it on one line and cuts it off', () => {
	assert.strictEqual(cleanDescription('  Jump\n\n and  run. '), 'Jump and run.')
	assert.strictEqual(cleanDescription('Jump and run. Then do it again!'), 'Jump and run.')
	assert.strictEqual(cleanDescription('Jump! Run? Go.'), 'Jump!')
	assert.strictEqual(cleanDescription(''), undefined)
	assert.strictEqual(cleanDescription(undefined), undefined)
	assert.strictEqual(cleanDescription('a'.repeat(140)), 'a'.repeat(140))
	assert.strictEqual(cleanDescription('a'.repeat(141)), 'a'.repeat(137) + '...')
	const long = cleanDescription('Mario jumps, '.repeat(30))
	assert.strictEqual(long, 'Mario jumps, '.repeat(10) + 'Mario...')
	assert.ok(long.length <= 140)
})

test('cleanTitle strips accents and keeps other scripts', () => {
	assert.strictEqual(cleanTitle('Pokémon Ōkami ōkami Señor Über'), 'Pokemon Okami okami Senor Uber')
	assert.strictEqual(cleanTitle('大神 ポケモン 포켓몬'), '大神 ポケモン 포켓몬')
})

test('readDB parses games', async () => {
	const games = await readDB(fixture)
	assert.strictEqual(games.length, 5)
})

test('gameToEntry maps fields and regions', async () => {
	const games = await readDB(fixture)
	const erase = gameToEntry(games[0])
	assert.strictEqual(erase.name, 'Auto Erase Disc (USA)')
	assert.strictEqual(erase.serial, '007E01')
	assert.strictEqual(erase.esrb_rating, 'E')
	assert.strictEqual(erase.releaseyear, '2007')
	assert.strictEqual(erase.type, 'Wii')
	assert.strictEqual(erase.region, 'USA')
	assert.strictEqual(erase.genre, undefined)
	assert.strictEqual(erase.analog, undefined)
	assert.strictEqual(erase.language, undefined)
	assert.deepStrictEqual(erase.roms, [])

	const deadSpace = gameToEntry(games[1])
	assert.strictEqual(deadSpace.genre, 'Action / Shooter')
	assert.strictEqual(deadSpace.pegi_rating, '18')
	assert.strictEqual(deadSpace.esrb_rating, undefined)
	assert.strictEqual(deadSpace.analog, 1)
	assert.strictEqual(deadSpace.language, 'English / German')
	assert.deepStrictEqual(deadSpace.roms, [])
	assert.strictEqual(deadSpace.controls, 'Wii Remote / Nunchuk / Classic Controller')
	assert.strictEqual(deadSpace.description, undefined)
	assert.strictEqual(erase.controls, 'Wii Remote')
	assert.strictEqual(gameToEntry(games[2], 'Wii U GamePad').controls, 'GameCube Controller')

	assert.strictEqual(gameToEntry(games[3]).cero_rating, 'C')
	assert.strictEqual(gameToEntry(games[3]).genre, 'Action / Platform / Adventure / Interactive Fiction')

	assert.strictEqual(gameToEntry(games[1]).name, 'DEAD SPACE (Europe) (En,De)')
	assert.strictEqual(gameToEntry(games[2]).name, 'Pokémon Colosseum (Korea)')
	assert.strictEqual(gameToEntry(games[2]).type, 'GameCube')
	assert.strictEqual(gameToEntry(games[4]), null)
})

test('getDatabase skips games without an ID', async () => {
	const games = await readDB(fixture)
	assert.deepStrictEqual(getDatabase(games).map(game => game.serial), ['007E01', 'RDSP69', 'GC6K01', 'GC6K01', 'ROWJ08'])
	assert.deepStrictEqual(getDatabase(games, 'Wii').map(game => game.serial), ['007E01', 'RDSP69', 'ROWJ08'])
	assert.deepStrictEqual(getDatabase(games, 'GameCube').map(game => game.serial), ['GC6K01', 'GC6K01'])
})

test('getDatabase writes a game for each dump', async () => {
	const games = await readDB(fixture)
	const roms = getDatabase(games, 'GameCube').map(({ name, crc }) => ({ name, crc }))
	assert.deepStrictEqual(roms, [
		{ name: 'Pokémon Colosseum (Korea)', crc: '1A2B3C4D' },
		{ name: 'Pokémon Colosseum (Korea) (Rev 1)', crc: 'FFFFFFFF' }
	])
})

test('getDat writes the header and entries', async () => {
	const games = await readDB(fixture)
	const dat = getDat(getDatabase(games, 'GameCube'), 'Nintendo - Nintendo GameCube', 'iso', '2026.11.05')
	assert.strictEqual(dat, `clrmamepro (
	name "Nintendo - Nintendo GameCube"
	description "Nintendo - Nintendo GameCube"
	version "2026.11.05"
	extensions "iso"
	homepage "https://github.com/RobLoach/libretro-database-gametdb"
)

game (
	name "Pokemon Colosseum (Korea)"
	serial "GC6K01"
	users 2
	region "Korea"
	language "Korean / XX"
	genre "Role-playing (RPG)"
	analog 1
	controls "GameCube Controller"
	description "Battle with 'Shadow' Pokémon."
	rom (
		name "Pokemon Colosseum (Korea).iso"
		size 1459978240
		crc 1A2B3C4D
		md5 0123456789ABCDEF0123456789ABCDEF
		sha1 0123456789ABCDEF0123456789ABCDEF01234567
		serial "GC6K01"
	)
)

game (
	name "Pokemon Colosseum (Korea) (Rev 1)"
	serial "GC6K01"
	users 2
	region "Korea"
	language "Korean / XX"
	genre "Role-playing (RPG)"
	analog 1
	controls "GameCube Controller"
	description "Battle with 'Shadow' Pokémon."
	rom (
		name "Pokemon Colosseum (Korea) (Rev 1).iso"
		size 1459978240
		crc FFFFFFFF
		serial "GC6K01"
	)
)
`)
})

test('getDat cleans quotes and skips zero users', async () => {
	const games = await readDB(fixture)
	const dat = getDat(getDatabase(games, 'Wii'), 'Nintendo - Nintendo Wii', 'iso')
	assert.match(dat, /version "\d{4}\.\d{2}\.\d{2}"/)
	assert.match(dat, /developer "EA 'Redwood'"/)
	assert.match(dat, /users 1\n/)
	assert.doesNotMatch(dat, /users 0/)
	assert.match(dat, /pegi_rating "18"\n	region "Europe"\n	language "English \/ German"\n	genre "Action \/ Shooter"\n	analog 1\n	controls "Wii Remote \/ Nunchuk \/ Classic Controller"\n/)
	assert.match(dat, /cero_rating "C"\n	region "Japan"\n/)
})

test('readDB parses the 3DS database, which has an element name starting with a digit', async () => {
	const games = await readDB(path.join(__dirname, 'fixtures', '3dstdb.xml'))
	const game = gameToEntry(games[0])
	assert.strictEqual(game.name, 'Metal Gear Solid: Snake Eater 3D (Europe)')
	assert.strictEqual(game.serial, 'AMGP')
	assert.strictEqual(game.region, 'Europe')
	assert.strictEqual(game.pegi_rating, '18')
	assert.strictEqual(game.controls, 'Circle Pad Pro')
	assert.strictEqual(game.analog, 1)
	assert.match(getDat(getDatabase(games), 'Nintendo - Nintendo 3DS', '3ds'), /name "Metal Gear Solid: Snake Eater 3D \(Europe\).3ds"\n		size 1073741824\n		crc 1A2B3C4D\n		serial "AMGP"/)
})

test('gameToEntry reads the DS players', async () => {
	const games = await readDB(path.join(__dirname, 'fixtures', 'dstdb.xml'))
	const game = gameToEntry(games[0])
	assert.strictEqual(game.name, 'WarioWare: Touched! (Demo) (USA)')
	assert.strictEqual(game.users, '2')
	assert.strictEqual(game.controls, 'Rumble Pak')
	assert.strictEqual(game.esrb_rating, 'E')
	assert.strictEqual(game.description, 'Microgames.')
})

test('gameToEntry reads the Switch regions and ratings', async () => {
	const games = await readDB(path.join(__dirname, 'fixtures', 'switchtdb.xml'))
	const joe = gameToEntry(games[1])
	assert.strictEqual(joe.name, 'NEW Joe & Mac - Caveman Ninja (World)')
	assert.strictEqual(joe.region, 'World')
	assert.strictEqual(joe.esrb_rating, 'E10+')
	assert.strictEqual(joe.pegi_rating, '7')
	assert.strictEqual(joe.users, '2')
	assert.strictEqual(joe.analog, 1)
	assert.strictEqual(joe.controls, 'Joy-Con / Pro Controller')
	assert.strictEqual(gameToEntry(games[0]).region, 'USA, Europe')
	assert.deepStrictEqual(getDatabase(games).map(({ name, crc }) => ({ name, crc })), [
		{ name: 'NEW Joe & Mac - Caveman Ninja (World)', crc: undefined },
		{ name: 'Quest Contents Install Tool (USA, Europe) (Rev 1.0.0)', crc: 'C4A2D267' },
		{ name: 'Quest Contents Install Tool (USA, Europe) (Rev 1.0.2)', crc: 'F9D4CB6C' }
	])
})

test('datEntry skips unknown values', () => {
	const dat = datEntry({ name: 'Game (USA)', serial: 'ABCD01', developer: '?????????', publisher: 'Nintendo?', description: 'Who??? What????' }, 'iso')
	assert.doesNotMatch(dat, /developer/)
	assert.doesNotMatch(dat, /description/)
	assert.match(dat, /publisher "Nintendo\?"/)
})

test('getDatabase only includes the given types', async () => {
	const games = await readDB(path.join(__dirname, 'fixtures', 'switchtdb.xml'))
	assert.deepStrictEqual(getDatabase(games, ['Switch']).map(game => game.serial), ['1CGNA', '1CGNA'])
	assert.deepStrictEqual(getDatabase(games, ['eShop']).map(game => game.serial), ['A22UA'])
})

test('gameToEntry removes tabs from names and hashes', () => {
	const game = gameToEntry({
		$: { name: 'GO Series D-Tank\t (Europe) (EN)' },
		id: ['KTAP'],
		region: ['PAL'],
		rom: [{ $: { crc: '\tb2398c1', md5: 'abc ' } }]
	})
	assert.strictEqual(game.name, 'GO Series D-Tank (Europe) (En)')
	assert.strictEqual(game.roms[0].crc, 'B2398C1')
	assert.strictEqual(game.roms[0].md5, 'ABC')
})

test('getDatabase adds language tags to games with the same name', () => {
	const game = (id, languages) => ({
		$: { name: 'Game' },
		id: [id],
		region: ['PAL'],
		languages: [languages],
		locale: [{ $: { lang: 'EN' }, title: ['Game'] }]
	})
	const names = getDatabase([game('GAMP01', 'EN,FR,SE'), game('GAMD01', 'DE'), game('OTHE01', 'EN')].concat({
		$: { name: 'Other' }, id: ['OTHP01'], region: ['PAL'], languages: ['EN'], locale: [{ $: { lang: 'EN' }, title: ['Other'] }]
	})).map(game => game.name)
	assert.deepStrictEqual(names, ['Game (Europe) (De)', 'Game (Europe) (En)', 'Game (Europe) (En,Fr,Sv)', 'Other (Europe)'])
})

test('gameToEntry uses another title when there is no English one, or skips the game', () => {
	const japanese = gameToEntry({
		$: { name: ' (Japan) (JA)' },
		id: ['KXNJ'],
		region: ['NTSC-J'],
		locale: [{ $: { lang: 'JA' }, title: ['ドラゴンクエストX　オンライン'] }]
	})
	assert.strictEqual(japanese.name, 'ドラゴンクエストX オンライン (Japan) (Ja)')
	assert.strictEqual(gameToEntry({ $: { name: '' }, id: ['A5XXD'] }), null)
	assert.strictEqual(gameToEntry({ $: { name: ' (EN)' }, id: ['ALP3A'], region: ['ALL'] }), null)
})

test('serialRegion reads the region from the serial', () => {
	assert.strictEqual(serialRegion('RMCE01'), 'NTSC-U')
	assert.strictEqual(serialRegion('AMGP'), 'PAL')
	assert.strictEqual(serialRegion('B5WQ'), 'PAL')
	assert.strictEqual(serialRegion('BLJM60001'), 'NTSC-J')
	assert.strictEqual(serialRegion('NPEB00001'), 'PAL')
	assert.strictEqual(serialRegion('NPHA80001'), 'NTSC-A')
	assert.strictEqual(serialRegion('A2AA'), undefined)
	assert.strictEqual(serialRegion('A3LVB'), undefined)
	assert.strictEqual(serialRegion('ASIA00048'), undefined)
})

test('gameToEntry uses the serial region when GameTDB has none, instead of USA', () => {
	const game = (id) => ({ $: { name: 'Game (EN)' }, id: [id], locale: [{ $: { lang: 'EN' }, title: ['Game'] }] })
	assert.strictEqual(gameToEntry(game('BLES00406')).name, 'Game (Europe)')
	assert.strictEqual(gameToEntry(game('A3LVB')).region, undefined)
	assert.strictEqual(gameToEntry(game('A3LVB')).name, 'Game')
})

test('getOutput adds downloads without renaming the discs', () => {
	const game = (id, type) => ({
		id: [id],
		type: [type],
		region: ['NTSC-U'],
		languages: ['EN'],
		locale: [{ $: { lang: 'EN' }, title: ['Axiom Verge'] }]
	})
	const games = [game('AVEE', 'eShop'), game('AVEE0W', 'WiiU'), game('HNQE', 'Channel')]
	const database = getOutput(games, { types: ['WiiU'], downloads: { types: ['eShop'], extension: 'wua' } })
	assert.deepStrictEqual(database.map(({ name, serial }) => ({ name, serial })), [
		{ name: 'Axiom Verge (USA)', serial: 'AVEE0W' },
		{ name: 'Axiom Verge (USA)', serial: 'AVEE' }
	])

	const dat = getDat(database, 'Nintendo - Nintendo Wii U', 'wux')
	assert.match(dat, /extensions "wux\|wua"/)
	assert.match(dat, /name "Axiom Verge \(USA\)\.wux"\n		serial "AVEE0W"/)
	assert.match(dat, /name "Axiom Verge \(USA\)\.wua"\n		serial "AVEE"/)
	assert.deepStrictEqual(getOutput(games, { types: ['WiiU'] }).map(game => game.serial), ['AVEE0W'])
})

test('renameGames uses the names of the same dumps, keeping the others', () => {
	const redump = parseDat(`clrmamepro (
	name "Nintendo - Wii"
)

game (
	name "Okami (USA)"
	serial "RVL-ROWE-USA"
	rom ( name "Okami (USA).iso" size 4699979776 crc 1a2b3c4d serial "RVL-ROWE-USA" )
)
game (
	name "No Dump (USA)"
	rom ( name "No Dump (USA).iso" )
)
`)
	assert.deepStrictEqual(redump, [
		{ name: 'Okami (USA)', region: undefined, language: undefined, serial: 'RVL-ROWE-USA', crc: '1A2B3C4D' },
		{ name: 'No Dump (USA)', region: undefined, language: undefined, serial: undefined, crc: undefined }
	])
	assert.deepStrictEqual(renameGames([
		{ name: 'Other: Demo (USA)', serial: 'DOTE01' },
		{ name: 'Ōkami: Wii (USA)', serial: 'ROWE08', crc: '1A2B3C4D' }
	], redump), [
		{ name: 'Okami (USA)', serial: 'ROWE08', crc: '1A2B3C4D' },
		{ name: 'Other: Demo (USA)', serial: 'DOTE01' }
	])
})

test('matchDigital finds games by CRC, serial, or an unambiguous title', () => {
	const game = (id, type, title, crc) => ({
		id: [id],
		type: [type],
		region: ['NTSC-U'],
		genre: ['puzzle'],
		locale: [{ $: { lang: 'EN' }, title: [title] }],
		rom: crc ? [{ $: { crc } }] : []
	})
	const games = [
		game('WAAE', 'WiiWare', 'Named Differently', '0000000a'),
		game('WBBE', 'WiiWare', 'Also Different'),
		game('WCCE', 'WiiWare', 'The Game: Part & Parcel'),
		game('XCCE', 'WiiWare', 'The Game: Part & Parcel (Demo)'),
		game('FDDE', 'VC-NES', 'Castle'),
		game('JDDE', 'VC-SNES', 'Castle'),
		game('WEEE', 'WiiWare', 'Twice'),
		game('WFFE', 'WiiWare', 'Twice'),
		game('RGGE01', '', 'Disc')
	]
	const matches = matchDigital(games, [
		{ name: 'By CRC (USA) (WiiWare)', region: 'USA', crc: '0000000A' },
		{ name: 'By Serial (USA) (WiiWare)', region: 'USA', serial: 'WBBE', crc: '0000000B' },
		{ name: 'Game, The - Part and Parcel (USA) (WiiWare)', region: 'USA, Europe', crc: '0000000C' },
		{ name: 'Castle (USA) (SNES) (Virtual Console)', region: 'USA', crc: '0000000D' },
		{ name: 'Castle (Japan) (SNES) (Virtual Console)', region: 'Japan', crc: '0000000E' },
		{ name: 'Castle (USA) (SNES) (Virtual Console) (DLC)', region: 'USA', crc: '0000000F' },
		{ name: 'Twice (USA) (WiiWare)', region: 'USA', crc: '00000010' },
		{ name: 'Disc (USA) (Channel)', region: 'USA', crc: '00000011' }
	])
	assert.deepStrictEqual(matches.map(({ serial, crc }) => ({ serial, crc })), [
		{ serial: 'WAAE', crc: '0000000A' },
		{ serial: 'WBBE', crc: '0000000B' },
		{ serial: 'WCCE', crc: '0000000C' },
		{ serial: 'JDDE', crc: '0000000D' }
	])
	assert.strictEqual(getMetadataDat(matches.slice(0, 1), 'Nintendo - Wii (Digital)', 'wad', '2026.12.27'), `clrmamepro (
	name "Nintendo - Wii (Digital)"
	description "Nintendo - Wii (Digital)"
	version "2026.12.27"
	extensions "wad"
	homepage "https://github.com/RobLoach/libretro-database-gametdb"
)

game (
	comment "By CRC (USA) (WiiWare)"
	serial "WAAE"
	genre "Puzzle"
	rom ( crc 0000000A )
)
`)
})

test('serialId reads the GameTDB ID from a serial', () => {
	assert.strictEqual(serialId('AMGP'), 'AMGP')
	assert.strictEqual(serialId('CTR-P-ABVE'), 'ABVE')
	assert.strictEqual(serialId('NTR-P-AXXJ'), 'AXXJ')
	assert.strictEqual(serialId('BLES-01393'), 'BLES01393')
	assert.strictEqual(serialId('BLES-00877/E/RUS'), 'BLES00877')
	assert.strictEqual(serialId('BLES-013931'), undefined)
	assert.strictEqual(serialId('!n/a'), undefined)
})

test('matchSource and getSourceDat add metadata under the keys of another database', () => {
	const game = (id, title, crc) => ({
		id: [id],
		type: ['DS'],
		region: ['NTSC-U'],
		languages: ['EN'],
		genre: ['puzzle'],
		locale: [{ $: { lang: 'EN' }, title: [title] }],
		rom: crc ? [{ $: { crc } }] : []
	})
	const games = [
		game('AAAE', 'Encrypted', '0000000A'),
		game('ABBE', 'No Dump'),
		game('ACCE', 'Only in GameTDB'),
		game('ADDE', 'Shared ID')
	]
	const output = { types: ['DS'] }
	const matches = matchSource(games, [
		{ name: 'Encrypted (USA)', serial: 'AAAE', crc: '000000A1', language: 'English / French' },
		{ name: 'No Dump - Renamed (USA)', serial: 'ABBE', crc: '000000B1' },
		{ name: 'Shared ID (USA)', serial: 'ADDE', crc: '000000D1' },
		{ name: 'Flash Cartridge (World)', serial: 'ADDE', crc: '000000D2' },
		{ name: 'By CRC (USA)', serial: 'DL-DOL-GAAE-USA', crc: '0000000A' },
		{ name: 'No Serial (USA)', crc: '000000E1' }
	], output)
	assert.deepStrictEqual(matches.map(({ id, serial, crc, language }) => ({ id, serial, crc, language })), [
		{ id: 'AAAE', serial: 'AAAE', crc: '000000A1', language: undefined },
		{ id: 'ABBE', serial: 'ABBE', crc: '000000B1', language: 'English' },
		{ id: 'ADDE', serial: 'ADDE', crc: '000000D1', language: 'English' },
		{ id: 'AAAE', serial: 'DL-DOL-GAAE-USA', crc: '0000000A', language: 'English' }
	])

	// Encrypted dumps are kept when matching by CRC
	const names = dat => parseDat(dat).map(game => game.name).filter(Boolean)
	const database = getDatabase(games, output.types)
	const byCrc = getSourceDat(database, matches.slice(0, 3), 'crc', 'Nintendo - Nintendo DS', 'nds')
	assert.deepStrictEqual(names(byCrc), ['Encrypted (USA)', 'Only in GameTDB (USA)'])
	assert.deepStrictEqual(names(getSourceDat(database, matches.slice(3), 'crc', 'Nintendo - Nintendo DS', 'nds')), ['No Dump (USA)', 'Only in GameTDB (USA)', 'Shared ID (USA)'])
	assert.match(byCrc, /comment "No Dump - Renamed \(USA\)"\n	serial "ABBE"\n	language "English"\n	genre "Puzzle"\n	rom \( crc 000000B1 \)/)

	const bySerial = getSourceDat(database, matches, 'serial', 'Nintendo - Nintendo GameCube', 'iso')
	assert.deepStrictEqual(names(bySerial), ['Only in GameTDB (USA)'])
	assert.match(bySerial, /rom \( serial "DL-DOL-GAAE-USA" \)/)
})

test('gameToEntry skips placeholder release dates', () => {
	const date = (year, month, day) => {
		const { releaseyear, releasemonth, releaseday } = gameToEntry({
			$: { name: 'Game (USA)' }, id: ['GAME01'], date: [{ $: { year, month, day } }]
		})
		return [releaseyear, releasemonth, releaseday]
	}
	assert.deepStrictEqual(date('2002', '11', '1'), ['2002', '11', '1'])
	assert.deepStrictEqual(date('2010', '1', '1'), [undefined, undefined, undefined])
	assert.deepStrictEqual(date('2010', '01', '01'), [undefined, undefined, undefined])
	assert.deepStrictEqual(date('2014', '', ''), [undefined, undefined, undefined])
	assert.deepStrictEqual(date('', '', ''), [undefined, undefined, undefined])
})

test('scanSerial hyphenates PlayStation 3 serials', () => {
	assert.strictEqual(scanSerial('BLES01393'), 'BLES-01393')
	assert.strictEqual(scanSerial('GAAE01'), 'GAAE01')
	assert.strictEqual(scanSerial('ABBE'), 'ABBE')
})

test('getSourceDat keeps PlayStation 3 serials that scans find', () => {
	const game = (id, title) => ({
		id: [id],
		type: ['PS3'],
		region: ['PAL'],
		locale: [{ $: { lang: 'EN' }, title: [title] }]
	})
	const games = [game('BLES00001', 'Plain'), game('BLES00002', 'Suffixed'), game('BLES00003', 'Shared'), game('BLES00004', 'Only in GameTDB')]
	const matches = matchSource(games, [
		{ name: 'Plain (Europe)', serial: 'BLES-00001' },
		{ name: 'Plain (Europe)', serial: 'BLES-00001/ANZ' },
		{ name: 'Suffixed (Europe) (En,Fr)', serial: 'BLES-00002/ANZ' },
		{ name: 'Shared (Europe)', serial: 'BLES-00003/E' },
		{ name: 'Shared (Russia)', serial: 'BLES-00003/RUS' }
	], { types: ['PS3'] })
	const dat = parseDat(getSourceDat(getDatabase(games), matches, 'serial', 'Sony - PlayStation 3', 'iso'))
	assert.deepStrictEqual(dat.filter(entry => entry.name).map(entry => [entry.name, entry.serial]), [
		['Only in GameTDB (Europe)', 'BLES-00004'],
		['Shared (Europe)', 'BLES-00003'],
		['Suffixed (Europe) (En,Fr)', 'BLES-00002']
	])
})
