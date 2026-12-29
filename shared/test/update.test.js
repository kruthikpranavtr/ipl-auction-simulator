import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLive, check, findPhotos, playerIn, profileFrom, readChanges } from '../../scripts/update-data.mjs';

const page = `
== Player retention ==
=== Retained players ===
{| class="wikitable"
|+ style="x" | [[Mumbai Indians|Mumbai Indians]]
! No.
|-
| 1
! scope="row" | {{sortname|Will|Jacks}}
| {{cr|ENG}} || {{INRConvert|5.25|c|lk=on}}
|}
== Auction ==
=== Sold players ===
{| class="wikitable"
! No.
|-
| 6
! scope="row" | {{sortname|Ben|Stokes}}
| {{cr|ENG}} || 45 || 200 || [[Kolkata Knight Riders]] || 1400 || {{N/A}}
|}
== Withdrawn players ==
{| class="wikitable"
! scope="col" | Player
|-
! scope="row" | {{sortname|Will|Jacks}}
| rowspan="2" | [[Mumbai Indians]] || {{INRConvert|5.25|c}} || Knee injury || 3 March 2027 || {{sortname|David|Payne|dab=cricketer}} || {{INRConvert|75|l}} || 5 March 2027 || {{Cite web|url=x}}
|-
! scope="row" | {{sortname|Naman|Dhir}}
| {{INRConvert|30|l}} || Personal reasons || 4 March 2027 || colspan="3" {{N/A}} || {{Cite web|url=y}}
|}
== References ==
`;

test('daily data: withdrawn players and replacements, with merged cells', () => {
  const { withdrawn, retained, sold } = readChanges(page);
  assert.equal(retained[0].name, 'Will Jacks');
  assert.equal(sold[0].name, 'Ben Stokes');
  assert.deepEqual(withdrawn.map((w) => [w.name, w.team, w.reason, w.replacement?.name, w.replacement?.price]), [['Will Jacks', 'MI', 'Knee injury', 'David Payne', 75], ['Naman Dhir', 'MI', 'Personal reasons', undefined, undefined]]);
  const { live } = buildLive({ changes: { retained, sold, withdrawn }, bundled: [{ name: 'Will Jacks' }], revision: 1, now: 'x', profiles: { 'David Payne': { role: 'BOWL', nationality: 'England' } } });
  assert.equal(live.out.length, 2);
  assert.deepEqual([live.added[0].name, live.added[0].replaces, live.added[0].role], ['David Payne', 'Will Jacks', 'BOWL']);
});

test('daily data: a broken page is refused', () => assert.throws(() => check(readChanges(page))));

test('daily data: names and profiles', () => {
  assert.equal(playerIn('{{sortname|Jack|Edwards|dab=cricketer, born 2000}}').article, 'Jack Edwards (cricketer, born 2000)');
  assert.deepEqual(profileFrom('| country = {{cr|SA}}\n| role = [[Bowler (cricket)|Bowler]]\n| batting = Left-handed\n| bowling = Right-arm [[fast bowling|fast]]\n'), { nationality: 'South Africa', role: 'BOWL', battingStyle: 'Left-hand bat', bowlingStyle: 'Right-arm fast' });
});

test('photos: only cricketers, only free licences', async () => {
  const wp = async () => ({ query: { pages: [
    { title: 'A', pageimage: 'A.jpg', pageprops: { 'wikibase-shortdesc': 'Indian cricketer' } }, { title: 'B', pageimage: 'B.jpg', pageprops: { 'wikibase-shortdesc': 'Film director' } },
    { title: 'C', pageimage: 'C.jpg', pageprops: { 'wikibase-shortdesc': 'English cricketer' } }] } });
  const commons = async ({ titles }) => ({ query: { pages: titles.split('|').map((title) => ({ title, imageinfo: [{ thumburl: 'https://t/x.jpg?u', descriptionurl: 'd', extmetadata: { LicenseShortName: { value: title.includes('C') ? 'Fair use' : 'CC BY-SA 4.0' }, Artist: { value: '<b>Me</b>' } } }] })) } });
  const found = await findPhotos(['A', 'B', 'C'].map((x) => ({ name: x, article: x })), { wp, commons });
  assert.deepEqual(found, { A: { photoUrl: 'https://t/x.jpg', photoCredit: 'Me · CC BY-SA 4.0 · Wikimedia Commons', photoSourceUrl: 'd' } });
});
