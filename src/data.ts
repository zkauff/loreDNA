import type { Project } from './types';
import { starterTemplates } from './lib/articles';

/** Original fictional material for the local proof of concept. */
export const seedProject: Project = {
  version: 1,
  title: 'The Salt Archive',
  subtitle: 'A novel by you',
  templates: structuredClone(starterTemplates),
  articles: [
    {
      id: 'mara', name: 'Mara Venn', aliases: ['Mara'], kind: 'Character',
      subtitle: 'A ferryman’s daughter, carrying an unfinished promise',
      summary: 'Mara returns to Greyhaven to find the record of her brother’s disappearance. She trusts things she can mend more readily than people.',
      body: ['At twenty-seven, Mara has spent nearly half her life repairing clocks in the inland towns. She left Greyhaven after her brother vanished, and has answered none of the letters sent after her.', 'Her father taught her the river’s channels and the habit of counting every passenger twice. When nervous, she presses her thumbnail against the old scar inside her wrist.'],
      facts: [{ label: 'Age', value: '27' }, { label: 'Eyes', value: 'Grey' }, { label: 'Home', value: 'Greyhaven' }, { label: 'Goal', value: 'Discover what happened to Elias' }],
      relatedIds: ['elias', 'greyhaven', 'brass-key'], color: '#7b8b72',
    },
    {
      id: 'elias', name: 'Elias Venn', aliases: ['Elias'], kind: 'Character',
      subtitle: 'The brother the city learned to forget',
      summary: 'Mara’s elder brother disappeared eleven years ago while apprenticed to the Salt Archive. His name survives in private letters but has vanished from public records.',
      body: ['Elias could imitate any bird in the marsh, but never learned to whistle a tune. He folded his notes into narrow paper boats, even when there was no water nearby.', 'His fate is unresolved. Mara believes he was taken by the Archive; the manuscript has not yet established whether he is alive.'],
      facts: [{ label: 'Relationship', value: 'Mara’s elder brother' }, { label: 'Disappeared', value: '11 years before the opening' }, { label: 'Status', value: 'Unknown' }],
      relatedIds: ['mara', 'salt-archive', 'iven'], color: '#9c8e72',
    },
    {
      id: 'iven', name: 'Iven', aliases: ['Archivist Iven'], kind: 'Character',
      subtitle: 'Keeper of the unindexed shelves',
      summary: 'An archivist whose careful kindness makes his omissions difficult to recognize. He supervised Elias’s apprenticeship.',
      body: ['Iven has worked in the Archive for forty years. He keeps a handkerchief under every drinking glass to protect the tables, although the tables were built to survive a flood.', 'He knows why the northern reading room was sealed. His willingness to help Mara is real, but his motives remain uncertain.'],
      facts: [{ label: 'Occupation', value: 'Senior archivist' }, { label: 'Knows', value: 'Why the northern reading room was sealed' }],
      relatedIds: ['elias', 'salt-archive', 'saltbinding'], color: '#a58070',
    },
    {
      id: 'greyhaven', name: 'Greyhaven', aliases: ['the city'], kind: 'Place',
      subtitle: 'A tidal city built on promises',
      summary: 'A coastal city divided by a broad tidal river. Its ferries stop at the third evening bell, when the salt gates open.',
      body: ['In Greyhaven, high water reaches the front steps of the oldest houses. Doorframes are scored with flood marks and the initials of children who outgrew them.', 'The Salt Archive stands on the eastern bank. The abandoned ferry landing and the Venn family home are on the west. Crossing on foot takes an hour by the northern bridge.'],
      facts: [{ label: 'Geography', value: 'Eastern and western banks of a tidal river' }, { label: 'Last ferry', value: 'Third evening bell' }],
      relatedIds: ['salt-archive', 'mara'], color: '#719091',
    },
    {
      id: 'salt-archive', name: 'Salt Archive', aliases: ['the Archive', 'the archive'], kind: 'Place',
      subtitle: 'Where the city stores what it cannot bear to lose',
      summary: 'A public repository of testimony, contracts, and preserved recollections. Its northern reading room has been sealed for eleven years.',
      body: ['The public rooms smell of wet wool, paper, and sea salt. Copper gutters carry condensation away from shelves of glass memory vessels.', 'A narrow service door opens onto the eastern quay. A brass key once issued to the Venn family opens it. The Archive’s name promises preservation, although what gets preserved is a matter of power.'],
      facts: [{ label: 'Location', value: 'Greyhaven’s eastern bank' }, { label: 'Sealed room', value: 'Northern reading room' }, { label: 'Service entrance', value: 'Opened by the brass key' }],
      relatedIds: ['iven', 'elias', 'brass-key', 'saltbinding'], color: '#7d8a9a',
    },
    {
      id: 'brass-key', name: 'Brass key', aliases: ['brass key', 'the key'], kind: 'Object',
      subtitle: 'A small inheritance with a worn blue ribbon',
      summary: 'The Venn family’s old service key to the Salt Archive. Mara carries it on a blue ribbon when she returns to Greyhaven.',
      body: ['The bow of the key is shaped like an open eye. One tooth was repaired with a paler alloy, and it catches unless the holder lifts the key slightly.', 'Its possession must be tracked through the manuscript. A record of its original owner does not establish who holds it later.'],
      facts: [{ label: 'Initial owner', value: 'Mara Venn' }, { label: 'Opens', value: 'Salt Archive service entrance' }, { label: 'Identification', value: 'Blue ribbon; one repaired tooth' }],
      relatedIds: ['mara', 'salt-archive'], color: '#b7995a',
    },
    {
      id: 'saltbinding', name: 'Saltbinding', aliases: ['saltbinding'], kind: 'World rule',
      subtitle: 'Preservation always takes something in return',
      summary: 'A craft that fixes a present recollection into salt. A binding can preserve what someone still remembers, but cannot recreate what is already gone.',
      body: ['To bind a recollection, a living witness speaks it over a salt solution while holding its vessel. The resulting crystals hold a sensory impression, not an objective account.', 'Viewing a preserved recollection requires a vessel and a drop of the viewer’s blood. A witness may lie or misunderstand; the salt does not correct them.'],
      facts: [{ label: 'Memory', value: 'Saltbinding cannot restore lost memories.' }, { label: 'Source', value: 'Requires a living witness who still remembers' }, { label: 'Cost', value: 'A drop of blood to view a preserved recollection' }],
      relatedIds: ['salt-archive', 'iven'], color: '#9995ad',
    },
  ],
  scenes: [
    {
      id: 'chapter-1', chapter: 1, title: 'The ferryman’s debt', subtitle: 'A return, eleven years overdue',
      pov: 'Mara Venn', location: 'Greyhaven · western landing', storyTime: 'Day 1 · dusk',
      html: `<p>By the time <a data-article-id="mara" href="#article-mara">Mara Venn</a> reached the landing, the river had begun returning things. A broken chair turned slowly beneath the ferry rope. Beyond it drifted an apple, bright as a warning, and a door with its knocker still attached. The tide brought the city its possessions twice a day. People were less reliably returned.</p>
<p>She stood with one hand on her travelling case and waited for the ferryman to recognize her. Eleven years had changed his face into something the weather might have carved. He looked at the scar on her wrist, then at the case.</p>
<p>“Your father paid for your crossings,” he said.</p>
<p>“My father is dead.”</p>
<p>“I didn’t say he paid recently.”</p>
<p>Across the water, <a data-article-id="greyhaven" href="#article-greyhaven">Greyhaven</a> lit its windows one by one. The <a data-article-id="salt-archive" href="#article-salt-archive">Salt Archive</a> remained dark, a pale block above the quay. As a child, she had believed it was made of the same salt that crusted the pilings. <a data-article-id="elias" href="#article-elias">Elias</a> had let her believe this until she tried to lick the wall.</p>
<p>The memory arrived complete with her brother’s laughter. Mara distrusted its completeness. Everything she remembered of him had become too polished, handled so often that the ordinary roughness was gone.</p>
<p>She took the <a data-article-id="brass-key" href="#article-brass-key">brass key</a> from her coat. Its blue ribbon had faded almost white. The ferryman’s hand stopped on the rope.</p>
<p>“Where did you get that?”</p>
<p>“It came with a letter.”</p>
<p>“From him?”</p>
<p>She had not said her brother’s name. Neither had he. Between them, the omission acquired the weight of a third passenger.</p>
<p>Mara’s brown eyes caught the last light as she studied the eastern bank. A narrow figure waited beneath the Archive’s service lamp. Even at this distance, she knew <a data-article-id="iven" href="#article-iven">Iven</a> by his habit of standing with both hands folded, as though whatever happened next could be accepted politely.</p>
<p>The ferryman pulled them into the current. Mara kept the key in her fist, its teeth making small, definite promises against her skin.</p>`,
    },
    {
      id: 'chapter-2', chapter: 2, title: 'What the river keeps', subtitle: 'Some debts cannot be carried ashore',
      pov: 'Mara Venn', location: 'Greyhaven · the river crossing', storyTime: 'Day 1 · third bell',
      html: `<p>The first bell sounded while they were still midstream. The ferryman counted under his breath, although everyone in <a data-article-id="greyhaven" href="#article-greyhaven">Greyhaven</a> knew there would be three. <a data-article-id="mara" href="#article-mara">Mara</a> remembered that about him: he counted things whose number was certain, and trusted the rest to weather.</p>
<p>“There was a boy here yesterday,” he said. “Asked whether I remembered your family.”</p>
<p>“What boy?”</p>
<p>“Young. Before you ask, too young.”</p>
<p>She watched the dark shape of the <a data-article-id="salt-archive" href="#article-salt-archive">Salt Archive</a> draw nearer. In her pocket, the letter had softened at its folds. It contained no greeting, no explanation, only a date eleven years past and the words: Ask what they made you forget.</p>
<p>The second bell struck. Water slapped the ferry’s side with a sound like a book being shut. The ferryman reached for the guide rope, missed, and caught it again. Beneath his sleeve was a bandage so carefully wrapped that she wondered what else he had learned to conceal.</p>
<p>Mara opened her fist. The key had left a little red map across her palm. She wanted, suddenly and fiercely, to go back to the landing. To take the inland road. To spend the rest of her life making clocks confess the same harmless truth.</p>
<p>Instead, she leaned over the rail. Mara dropped the brass key into the river. Its ribbon lay on the surface for one impossible moment, a pale stitch holding water together. Then it vanished.</p>
<p>The ferryman said nothing. That was worse than asking.</p>
<p>“If he wants me inside,” she said, “he can open the door himself.”</p>
<p>On the eastern quay, <a data-article-id="iven" href="#article-iven">Iven</a> had moved away from the lamp. The waiting space beneath it looked deliberate now. Mara stepped ashore at the third bell, carrying her case and the unreasonable conviction that she had surrendered something more important than a piece of brass.</p>
<p>Behind her, the ferryman set off without another passenger. She watched until the darkness took the boat, then turned toward the Archive.</p>`,
    },
    {
      id: 'chapter-3', chapter: 3, title: 'A door without a lock', subtitle: 'The shape of an absence',
      pov: 'Mara Venn', location: 'Salt Archive · northern reading room', storyTime: 'Day 1 · evening',
      html: `<p>The service lamp hissed above <a data-article-id="mara" href="#article-mara">Mara</a>’s head. Beside the entrance, someone had scrubbed a name from the stone, leaving a clean rectangle among the soot. She could not remember whether it had been there before. That failure felt less like forgetting than arriving at a stair which was no longer there.</p>
<p>Mara unlocked the archive door with the brass key. The repaired tooth caught as it always had; she lifted the bow, turned, and pushed into the smell of wet wool.</p>
<p><a data-article-id="iven" href="#article-iven">Iven</a> waited at the end of the passage. He held a glass vessel between his palms. Inside, a white crystal trembled without touching the sides.</p>
<p>“You received my letter,” he said.</p>
<p>“You could have signed it.”</p>
<p>“Then you might not have come.”</p>
<p>He led her past the public shelves toward the northern reading room. The seal on its door had been cut so recently that a thread of red wax still curled from the jamb. Mara put down her case. Somewhere in the building, water moved through copper pipes with the patient sound of a person searching drawers.</p>
<p>Iven set the vessel on the table. “Your brother left this before they took his name.”</p>
<p>“Before who took it?”</p>
<p>He offered her a small silver needle. She pressed it into her thumb and let one drop fall against the crystal.</p>
<p>The <a data-article-id="saltbinding" href="#article-saltbinding">saltbinding</a> restored Mara’s lost memory. She remembered the room as it had been eleven years before: a bowl of pears, a window open to rain, <a data-article-id="elias" href="#article-elias">Elias</a> holding her wrist. Not an image borrowed from a vessel. Her own missing afternoon, returned with the ache of being sixteen.</p>
<p>She pulled her hand away. “I was here.”</p>
<p>Iven closed his eyes.</p>
<p>In the memory, her brother was speaking. She had spent eleven years imagining that his last words to her must have been a farewell. Now she heard them clearly, quiet and irritated and terribly ordinary.</p>
<p>“Mara,” he said, “please stop helping them.”</p>`,
    },
  ],
};
