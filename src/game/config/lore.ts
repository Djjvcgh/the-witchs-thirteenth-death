export interface Memory {
  id: string
  title: string
  source: string
  text: string
}

const livingMemories = [
  { id: 'sanctuary-register', title: '圣堂名簿', source: '安魂圣所', text: '《复生名簿》起初只记魔女的名字。后来，王室把阵亡士兵也添了进去，名下各有一栏，写着还欠王国几年。最后一页沾着蜡，有人抄下所有的名字，却把那一栏留空了。' },
  { id: 'gallery-memory', title: '月光残响', source: '坍塌月光回廊', text: '侍女每晚把一碗水放在窗边，好让送葬归来的人洗手。复生令颁下之后，水碗仍然是满的。有人在碗底刻了两个字：慢走。' },
  { id: 'courtyard-memory', title: '钟楼残响', source: '钟楼前庭', text: '敲钟的人说，每响一次，就等一个人把自己的名字念完。后来复生仪式催得紧，钟响得越来越快。最后一夜，他把钟锤扔进了池塘。' },
  { id: 'stairs-inscription', title: '长阶碑文', source: '裂隙长阶', text: '此阶尽头，十二刻痕的魔女亲自守门。来访者可携一盏灯。若门内有人问及你的死期，请先告诉她，明日你原想做什么。' },
  { id: 'witch-memory', title: '未赴的约', source: '十二刻痕圣坛', text: '她在仪式簿背面写：第十三道封印从未存在。我约了人在河岸见面。若她比我先到，就请她替我在窗台种一盆薄荷，记得朝阳。' },
] as const satisfies readonly Memory[]

function ferryMemories(id: string, title: string, words: readonly string[]): Memory[] {
  return words.map((text, index) => ({
    id: index === 0 ? id : `${id}:${index + 1}`,
    title, source: '彼岸渡口', text,
  }))
}

const ferryPassages: Readonly<Record<string, readonly Memory[]>> = {
  'ferry-memory': ferryMemories('ferry-memory', '水边的等候', [
    '有个孩子把鞋脱在水边。他说，母亲说过可以弄湿脚，只要还记得把鞋带回家。',
    '鞋还在原处，水位却低了。他把袖口卷起来，想看看河底那些发亮的小东西。',
    '这一回鞋里各装了一把圆石。孩子把轻的那只递给你，说这只带在路上不会太累。',
  ]),
  'ferry-ferryman': ferryMemories('ferry-ferryman', '摆渡人的灯', [
    '摆渡人说，你可以晚一点作决定。他把灯拨亮，问你知不知道岸上现在开的是什么花。',
    '摆渡人的木椅歪了。他用一张旧船票垫平椅脚，请你坐下喝口水。',
    '他认得你的脚步声。还没等你开口，他就把那盏不怕风的灯放到了岸边。',
  ]),
  'ferry-bloom': ferryMemories('ferry-bloom', '留给明日', [
    '有人隔着河问，活着时最舍不得什么。另一边想了很久，回答说，是洗过晒暖的床单。',
    '河风把一截晾衣绳吹过来。你忽然记起，原来晒衣服的时候也可以什么都不做。',
    '有人托你带句话回去：等天晴再晾衣服也来得及。你可以先吃一顿热饭。',
  ]),
}

const memories = [...livingMemories, ...Object.values(ferryPassages).flat()]

export function findMemory(id: string): Memory | undefined {
  return memories.find((memory) => memory.id === id)
}

export function memoryAt(id: string, ferryCount: number): Memory | undefined {
  const passages = ferryPassages[id]
  return passages ? passages[ferryCount % passages.length] : findMemory(id)
}
