import forestCover from './assets/landscape-mountain-lake.jpg'
import booksCover from './assets/landscape-coast.jpg'
import mountainLakeCover from './assets/landscape-mountain-lake.jpg'
import coastCover from './assets/landscape-coast.jpg'
import alpineCover from './assets/landscape-alpine.jpg'
import lakeCover from './assets/landscape-lake.jpg'
import type { Article, WordEntry } from './types'

const entries: WordEntry[] = [
  ['ability', '/əˈbɪləti/', 'n.', '能力；才能', 'Reading builds your ability to focus.', '阅读能培养你的专注能力。', 'A2'],
  ['ancient', '/ˈeɪnʃənt/', 'adj.', '古老的；古代的', 'The forest contains many ancient trees.', '这片森林中有许多古树。', 'A2'],
  ['attention', '/əˈtenʃn/', 'n.', '注意；关注', 'The idea caught her attention.', '这个想法引起了她的注意。', 'A2'],
  ['benefit', '/ˈbenɪfɪt/', 'n./v.', '益处；使受益', 'Daily reading has a lasting benefit.', '每日阅读有长久的益处。', 'A2'],
  ['biodiversity', '/ˌbaɪoʊdaɪˈvɜːrsəti/', 'n.', '生物多样性', 'Rainforests support rich biodiversity.', '雨林孕育着丰富的生物多样性。', 'B2'],
  ['calm', '/kɑːm/', 'adj./v.', '平静的；使平静', 'A short walk can calm the mind.', '短暂散步能让头脑平静。', 'A2'],
  ['canopy', '/ˈkænəpi/', 'n.', '树冠层；顶篷', 'Birds moved through the forest canopy.', '鸟儿在森林树冠间穿梭。', 'B2'],
  ['carbon', '/ˈkɑːrbən/', 'n.', '碳', 'Trees store carbon as they grow.', '树木在生长过程中储存碳。', 'B1'],
  ['century', '/ˈsentʃəri/', 'n.', '世纪；百年', 'The library is over a century old.', '这座图书馆已有一百多年历史。', 'A2'],
  ['challenge', '/ˈtʃælɪndʒ/', 'n./v.', '挑战；质疑', 'A difficult book can challenge you.', '一本有难度的书能带给你挑战。', 'A2'],
  ['community', '/kəˈmjuːnəti/', 'n.', '群落；社区', 'The forest is a living community.', '森林是一个鲜活的群落。', 'A2'],
  ['concentration', '/ˌkɑːnsnˈtreɪʃn/', 'n.', '专注；集中', 'Silence improves concentration.', '安静有助于提高专注力。', 'B1'],
  ['connect', '/kəˈnekt/', 'v.', '连接；产生联系', 'Stories connect people across cultures.', '故事把不同文化的人联系起来。', 'A2'],
  ['conservation', '/ˌkɑːnsərˈveɪʃn/', 'n.', '保护；保存', 'Conservation protects natural habitats.', '自然保护能守护栖息地。', 'B2'],
  ['curious', '/ˈkjʊriəs/', 'adj.', '好奇的', 'Curious readers ask better questions.', '好奇的读者会提出更好的问题。', 'A2'],
  ['decline', '/dɪˈklaɪn/', 'n./v.', '下降；衰退', 'Some species are in rapid decline.', '一些物种正在迅速减少。', 'B1'],
  ['deep', '/diːp/', 'adj./adv.', '深的；深入地', 'Take a deep breath before you begin.', '开始前先深呼吸。', 'A1'],
  ['discover', '/dɪˈskʌvər/', 'v.', '发现；了解到', 'We discover new ideas through books.', '我们通过书籍发现新思想。', 'A2'],
  ['ecosystem', '/ˈiːkoʊsɪstəm/', 'n.', '生态系统', 'Every species supports the ecosystem.', '每个物种都支撑着生态系统。', 'B1'],
  ['empathy', '/ˈempəθi/', 'n.', '同理心；共情', 'Fiction can develop empathy.', '小说可以培养同理心。', 'B2'],
  ['environment', '/ɪnˈvaɪrənmənt/', 'n.', '环境', 'We all share the same environment.', '我们共享同一个环境。', 'A2'],
  ['essential', '/ɪˈsenʃl/', 'adj.', '极其重要的；必不可少的', 'Water is essential for every forest.', '水对每片森林都必不可少。', 'B1'],
  ['explore', '/ɪkˈsplɔːr/', 'v.', '探索；探究', 'Books let us explore distant places.', '书让我们探索遥远的地方。', 'A2'],
  ['focus', '/ˈfoʊkəs/', 'n./v.', '专注；焦点', 'Put your phone away and focus.', '把手机收起来，集中注意力。', 'A2'],
  ['fragile', '/ˈfrædʒl/', 'adj.', '脆弱的；易损的', 'This is a fragile ecosystem.', '这是一个脆弱的生态系统。', 'B1'],
  ['habitat', '/ˈhæbɪtæt/', 'n.', '栖息地', 'The wetland is an important habitat.', '这片湿地是重要的栖息地。', 'B1'],
  ['imagination', '/ɪˌmædʒɪˈneɪʃn/', 'n.', '想象力', 'Reading feeds a child’s imagination.', '阅读滋养孩子的想象力。', 'B1'],
  ['improve', '/ɪmˈpruːv/', 'v.', '改善；提高', 'Practice will improve your vocabulary.', '练习会提升你的词汇量。', 'A2'],
  ['influence', '/ˈɪnfluəns/', 'n./v.', '影响', 'Forests influence the local climate.', '森林影响当地气候。', 'B1'],
  ['knowledge', '/ˈnɑːlɪdʒ/', 'n.', '知识；了解', 'Knowledge grows when it is shared.', '知识在分享中增长。', 'A2'],
  ['layer', '/ˈleɪər/', 'n.', '层；层次', 'The forest has several distinct layers.', '森林有数个不同的层次。', 'B1'],
  ['memory', '/ˈmeməri/', 'n.', '记忆；回忆', 'Sleep helps turn learning into memory.', '睡眠帮助把学习转化为记忆。', 'A2'],
  ['native', '/ˈneɪtɪv/', 'adj./n.', '本地的；原生的', 'Native plants need less water.', '本土植物需要更少的水。', 'B1'],
  ['perspective', '/pərˈspektɪv/', 'n.', '视角；观点', 'A novel offers a different perspective.', '小说提供了不同的视角。', 'B2'],
  ['protect', '/prəˈtekt/', 'v.', '保护', 'Strong laws protect the forest.', '有力的法律保护森林。', 'A2'],
  ['recover', '/rɪˈkʌvər/', 'v.', '恢复；康复', 'Damaged forests can slowly recover.', '受损的森林可以慢慢恢复。', 'B1'],
  ['reduce', '/rɪˈduːs/', 'v.', '减少；降低', 'Trees help reduce city heat.', '树木有助于降低城市热度。', 'A2'],
  ['reflect', '/rɪˈflekt/', 'v.', '反映；认真思考', 'Pause to reflect on what you read.', '停下来思考你所读的内容。', 'B1'],
  ['region', '/ˈriːdʒən/', 'n.', '地区；区域', 'The species lives in this region.', '这一物种生活在该地区。', 'A2'],
  ['resilient', '/rɪˈzɪliənt/', 'adj.', '有韧性的；能复原的', 'Diverse forests are more resilient.', '多样化的森林更具复原力。', 'B2'],
  ['resource', '/ˈriːsɔːrs/', 'n.', '资源；资料', 'Time is a valuable resource.', '时间是一种宝贵资源。', 'A2'],
  ['restore', '/rɪˈstɔːr/', 'v.', '修复；恢复', 'Volunteers helped restore the woodland.', '志愿者帮助修复了林地。', 'B2'],
  ['species', '/ˈspiːʃiːz/', 'n.', '物种', 'Thousands of species live here.', '成千上万的物种生活在这里。', 'B1'],
  ['stress', '/stres/', 'n./v.', '压力；强调', 'Reading may lower everyday stress.', '阅读可能减轻日常压力。', 'A2'],
  ['survive', '/sərˈvaɪv/', 'v.', '生存；幸存', 'Animals need space to survive.', '动物需要生存空间。', 'A2'],
  ['sustainable', '/səˈsteɪnəbl/', 'adj.', '可持续的', 'We need sustainable ways to live.', '我们需要可持续的生活方式。', 'B2'],
  ['thought', '/θɔːt/', 'n.', '想法；思考', 'Write down one thought after reading.', '读后写下一个想法。', 'A2'],
  ['understory', '/ˈʌndərstɔːri/', 'n.', '林下层', 'Young trees grow in the understory.', '幼树在林下层生长。', 'C1'],
  ['valuable', '/ˈvæljuəbl/', 'adj.', '有价值的；宝贵的', 'Old forests are extremely valuable.', '古老森林极其宝贵。', 'A2'],
  ['vocabulary', '/voʊˈkæbjəleri/', 'n.', '词汇；词汇量', 'Regular reading expands vocabulary.', '经常阅读能扩大词汇量。', 'B1'],
] .map(([word, phonetic, part, definition, example, exampleTranslation, level]) => ({
  word, phonetic, part, definition, example, exampleTranslation, level, dictionarySource: 'local',
})) as WordEntry[]

export const dictionary = Object.fromEntries(entries.map((entry) => [entry.word, entry]))
export const dictionaryEntries = entries

export const articles: Article[] = [
  {
    id: 'forest-network',
    title: 'The Secret Network of a Forest',
    chineseTitle: '森林中隐秘的网络',
    summary: 'Trees may look quiet, but below the ground they are constantly exchanging resources and information.',
    category: '自然',
    level: 'B1',
    minutes: 6,
    cover: forestCover,
    paragraphs: [
      'A forest may look calm and still, but it is a busy living community. Ancient trees, young plants, birds, insects, and fungi all connect with one another. Together, they create an ecosystem that is both complex and surprisingly fragile.',
      'High above the ground, the canopy catches sunlight. Below it, the understory offers a cooler habitat for native plants and animals. Each layer supports different species, and every species has a role in keeping the forest healthy.',
      'The most surprising connections are hidden underground. Fungi grow around tree roots and help trees collect water and essential resources. In return, trees share carbon made from sunlight. This network may even help a damaged tree recover.',
      'Forests also influence the environment far beyond their borders. They store carbon, reduce heat, protect water, and support biodiversity. A diverse forest is often more resilient when the climate changes.',
      'Conservation is not only about protecting individual trees. It means protecting the relationships between them. When people restore native plants and protect old habitats, the whole forest community has a better chance to survive.',
    ],
  },
  {
    id: 'reading-brain',
    title: 'What Reading Does to Your Brain',
    chineseTitle: '阅读如何改变大脑',
    summary: 'A few quiet pages each day can strengthen focus, memory, imagination, and empathy.',
    category: '成长',
    level: 'B1',
    minutes: 5,
    cover: booksCover,
    paragraphs: [
      'Reading is more than a way to collect knowledge. It is an active exercise for the brain. As your eyes move across a page, your mind connects language, memory, and imagination to create meaning.',
      'Regular reading can improve concentration. Unlike short online messages, a book asks you to hold your attention for a longer time. This ability to focus becomes valuable in study, work, and everyday life.',
      'Stories also let readers explore another person’s perspective. We follow unfamiliar thoughts and feelings, which can build empathy. A curious reader may discover that people from distant places share many of the same hopes and challenges.',
      'Even a short reading habit can reduce stress. Choosing a calm environment and reading for ten minutes gives the mind space to slow down. Afterward, take a moment to reflect on one new word or idea.',
    ],
  },
]

export const readingCovers = [forestCover, mountainLakeCover, coastCover, alpineCover, lakeCover]

export const popularSearches = ['focus', 'resilient', 'perspective', 'ecosystem', 'empathy']

export const resolveWord = (raw: string): WordEntry => {
  const word = raw.toLowerCase().replace(/[^a-z']/g, '')
  const candidates = [
    word,
    word.endsWith('ies') ? `${word.slice(0, -3)}y` : '',
    word.endsWith('ing') ? word.slice(0, -3) : '',
    word.endsWith('ed') ? word.slice(0, -2) : '',
    word.endsWith('s') ? word.slice(0, -1) : '',
  ]
  const found = candidates.find((candidate) => dictionary[candidate])
  if (found) return dictionary[found]

  return {
    word,
    phonetic: '',
    part: 'word',
    definition: '基础词库暂未收录详细释义，可先加入生词本稍后复习。',
    example: `You found “${word}” while reading.`,
    exampleTranslation: `你在阅读中遇到了 “${word}”。`,
    level: 'B1',
    dictionarySource: 'fallback',
  }
}
