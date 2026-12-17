const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, filename);
const { lightColors, darkColors } = require('../src/presentation/theme/colors');
const { barMagnitude, signedChartScale } = require('../src/presentation/models/chartScale');

function luminance(hex) {
  const values = hex.slice(1).match(/../g).map(part => parseInt(part, 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test('UX: texto e ações principais têm contraste mínimo de 4,5:1 nos dois temas', () => {
  for (const colors of [lightColors, darkColors]) {
    for (const surface of ['background', 'surface', 'surfaceSecondary', 'accentSurface']) {
      for (const text of ['text', 'muted', 'primary', 'income', 'expense', 'warning']) {
        assert.ok(contrast(colors[text], colors[surface]) >= 4.5, `${text}/${surface}: ${contrast(colors[text], colors[surface])}`);
      }
    }
    assert.ok(contrast(colors.primary, colors.onPrimary) >= 4.5);
    assert.ok(contrast(colors.expense, colors.onExpense) >= 4.5);
  }
});
test('UX: bordas dos campos de entrada têm contraste mínimo de 3:1', () => {
  for (const colors of [lightColors, darkColors]) {
    assert.ok(contrast(colors.inputBorder, colors.surfaceSecondary) >= 3);
    assert.ok(contrast(colors.primary, colors.surfaceSecondary) >= 3);
  }
});
test('UX: escalas proporcionais preservam zero, sinal e máximo de referência', () => {
  assert.equal(barMagnitude(-50, 100), 0.5);
  assert.equal(barMagnitude(0, 100), 0);
  assert.equal(barMagnitude(200, 100), 1);
  assert.equal(barMagnitude(NaN, 100), 0);
  assert.equal(barMagnitude(50, 0), 0);
});
test('UX: gráfico de resultado negativo utiliza linha zero e mesma escala', () => {
  const s = signedChartScale([100, 200, -100], 120);
  assert.equal(s.above, 80);
  assert.equal(s.below, 40);
  assert.deepEqual(s.bars, [{above:40,below:0},{above:80,below:0},{above:0,below:40}]);
  assert.deepEqual(signedChartScale([0,0,0], 112), {above:112,below:0,bars:[{above:0,below:0},{above:0,below:0},{above:0,below:0}]});
  assert.deepEqual(signedChartScale([200,100,100], 100).bars, [{above:100,below:0},{above:50,below:0},{above:50,below:0}]);
});

const { designTokens, visualPalettes } = require('../src/presentation/theme/designTokens');
test('UX10: gradientes preservam contraste de texto, indicadores e ações nos dois temas', () => {
  for (const [mode, colors] of [['light', lightColors], ['dark', darkColors]]) {
    const palette = visualPalettes[mode];
    for (const bg of palette.heroGradient) {
      for (const name of ['text', 'muted', 'primary', 'income', 'expense', 'warning']) {
        assert.ok(contrast(colors[name], bg) >= 4.5, `${mode} ${name}/${bg}: ${contrast(colors[name], bg)}`);
      }
    }
    for (const bg of palette.actionGradient) assert.ok(contrast(colors.onPrimary, bg) >= 4.5);
    for (const bg of palette.headerIcon) assert.ok(contrast(colors.primary, bg) >= 3);
  }
});
test('UX10: controles compartilhados e tipografia mantêm dimensões mínimas e hierarquia', () => {
  assert.ok(designTokens.control.minHeight >= 48);
  const { typography, radius, spacing } = designTokens;
  for (const [name, style] of Object.entries(typography)) {
    assert.ok(style.lineHeight >= style.fontSize * 1.2, name);
  }
  assert.ok(typography.hero.fontSize > typography.title.fontSize);
  assert.ok(typography.title.fontSize > typography.subtitle.fontSize);
  assert.ok(typography.subtitle.fontSize > typography.body.fontSize);
  assert.ok(typography.body.fontSize > typography.caption.fontSize);
  assert.ok(radius.sm < radius.md && radius.md < radius.lg);
  assert.ok(spacing.xs < spacing.sm && spacing.sm < spacing.md && spacing.md < spacing.lg && spacing.lg < spacing.xl);
});

const { outlinedActionStyle } = require('../src/presentation/theme/designTokens');
test('UX10 ações: contorno e textos contrastantes nos dois temas, foco e pressão sem deslocamento, estado bloqueado neutro', () => {
  for (const colors of [lightColors, darkColors]) {
    const base = outlinedActionStyle(colors, false, false, false);
    const focus = outlinedActionStyle(colors, true, false, false);
    const pressed = outlinedActionStyle(colors, false, true, false);
    assert.equal(base.borderWidth, 1);
    assert.equal(focus.borderWidth, 2);
    assert.equal(pressed.borderWidth, 2);
    assert.notEqual(pressed.backgroundColor, base.backgroundColor);
    for (const state of [base, focus, pressed]) {
      assert.equal(state.paddingHorizontal + state.borderWidth, base.paddingHorizontal + base.borderWidth);
      assert.equal(state.paddingVertical + state.borderWidth, base.paddingVertical + base.borderWidth);
      assert.ok(contrast(state.borderColor, colors.surface) >= 3);
      assert.ok(contrast(state.borderColor, state.backgroundColor) >= 3);
      for (const text of ['primary', 'muted', 'expense', 'income']) {
        assert.ok(contrast(colors[text], state.backgroundColor) >= 4.5);
      }
    }
    assert.deepEqual(outlinedActionStyle(colors, true, true, true), base);
  }
});

const { categoryVisualIcon, categoryGlyphColor } = require('../src/presentation/models/categoryPresentation');
const { CATEGORY_COLORS, CATEGORY_ICONS } = require('../src/domain/services/categoryPreferences');
const { defaultCategories } = require('../src/domain/services/categoryCatalog');
test('UX10L1: ícones por grupo, preferências explícitas e herança visual não modificam as categorias', () => {
  const root = { id: 'category-health' }, child = { id: 'sub-custom', parentId: root.id };
  assert.equal(categoryVisualIcon(root), 'medkit-outline');
  assert.equal(categoryVisualIcon(child, root), 'medkit-outline');
  assert.equal(categoryVisualIcon(child, { ...root, icon: 'heart-outline' }), 'heart-outline');
  assert.equal(categoryVisualIcon({ ...child, icon: 'star-outline' }, { ...root, icon: 'heart-outline' }), 'star-outline');
  assert.equal(categoryVisualIcon({ id: 'custom' }), 'pricetag-outline');
  assert.equal(categoryVisualIcon({ id: '__proto__' }), 'pricetag-outline');
  for (const category of defaultCategories()) assert.ok(CATEGORY_ICONS.includes(categoryVisualIcon(category)));
  assert.deepEqual(root, { id: 'category-health' });
  assert.deepEqual(child, { id: 'sub-custom', parentId: root.id });
});
test('UX10L1: símbolos sobre cores personalizadas mantêm contraste de 4,5:1', () => {
  for (const color of [...CATEGORY_COLORS, '#000000', '#FFFFFF', '#777777', '#767676', '#FF0000', '#00FF00', '#0000FF']) {
    assert.ok(contrast(color, categoryGlyphColor(color)) >= 4.5, color);
  }
});

const { classificationCount, classificationSubtitle, categoryChoiceRows } = require('../src/presentation/models/categoryPresentation');
const { addMissingSubcategories } = require('../src/domain/services/subcategoryCatalog');
test('UX10L2: catálogo completo usa glifos disponíveis, específicos por ID, sem alterar as preferências persistidas', () => {
  const glyphs = require('@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json');
  const catalog = addMissingSubcategories(defaultCategories());
  const byId = new Map(catalog.map(c => [c.id,c]));
  const snapshot = JSON.stringify(catalog);
  assert.equal(catalog.length,206);
  const icons = catalog.map(c => categoryVisualIcon(c,byId.get(c.parentId)));
  assert.ok(icons.every(i => Object.hasOwn(glyphs,i)));
  assert.ok(new Set(icons).size >= 40);
  const pharmacy = byId.get('subcategory-health-pharmacy');
  const parent = byId.get(pharmacy.parentId);
  assert.equal(categoryVisualIcon(pharmacy,parent),'medical-outline');
  assert.equal(categoryVisualIcon(byId.get('subcategory-health-exams'),parent),'flask-outline');
  assert.equal(categoryVisualIcon(byId.get('subcategory-health-dentist'),parent),'happy-outline');
  assert.equal(categoryVisualIcon(byId.get('subcategory-banking-iof')),'calculator-outline');
  assert.equal(categoryVisualIcon({...pharmacy,name:'Renomeada'},parent),'medical-outline');
  assert.equal(categoryVisualIcon({...pharmacy,icon:'star-outline'},parent),'star-outline');
  assert.equal(categoryVisualIcon(pharmacy,{...parent,icon:'heart-outline'}),'heart-outline');
  assert.equal(categoryVisualIcon({...pharmacy,id:'category:'+pharmacy.id,parentId:'category:'+parent.id,usageId:pharmacy.id}),'medical-outline');
  assert.equal(JSON.stringify(catalog),snapshot);
});
test('UX10L2: contadores flexionam singular e plural, e linha padrão ativa não repete rótulo', () => {
  assert.deepEqual([0,1,2].map(n=>classificationCount(n)),['0 categorias','1 categoria','2 categorias']);
  assert.deepEqual([0,1,2].map(n=>classificationCount(n,true)),['0 subcategorias','1 subcategoria','2 subcategorias']);
  assert.equal(classificationSubtitle({isActive:true,isDefault:true}),undefined);
  assert.equal(classificationSubtitle({isActive:true,isDefault:false}),'Personalizada');
  for(const isDefault of [true,false]) assert.equal(classificationSubtitle({isActive:false,isDefault}),'Inativa');
});
test('UX10L2: seletor mantém opções elegíveis, busca sem acento, ordem zero, caminho e seleção de grupo', () => {
  const root={id:'root',name:'Saúde'}, a={id:'a',name:'Farmácia',parentId:'root',sortOrder:1}, b={id:'b',name:'Vitaminas',parentId:'root',sortOrder:0};
  const all={id:'all',name:'Todas'}, other={id:'other',name:'Alimentação'}, orphan={id:'c',name:'Moradia › Aluguel',parentId:'not-eligible'};
  const options=[root,a,b,all,other,orphan];
  const ids=(query,group)=>categoryChoiceRows(options,query,group).rows.map(x=>x.id);
  assert.deepEqual(ids('',null),['all','other','c','root']);
  assert.deepEqual(ids('','root'),['all','other','c','root','b','a']);
  assert.deepEqual(ids('  FARMACIA  ',null),['a']);
  assert.deepEqual(ids('saude',null),['root','b','a']);
  assert.deepEqual(ids('aluguel',null),['c']);
  assert.deepEqual(ids('inexistente',null),[]);
  assert.equal(categoryChoiceRows(options,'farmacia',null).byId.get('root'),root);
  assert.deepEqual(options,[root,a,b,all,other,orphan]);
});

test('UX10M27: glifo e contorno da ação Adicionar contrastam nos estados normal e selecionado', () => {
  for (const [mode, colors] of [['light', lightColors], ['dark', darkColors]]) {
    const palette = visualPalettes[mode];
    const expected = mode === 'light' ? '#FFFFFF' : '#0A2734';
    assert.equal(palette.addGlyph, expected);
    assert.notDeepEqual(palette.addSelectedGradient, palette.actionGradient);
    for (const gradient of [palette.actionGradient, palette.addSelectedGradient]) {
      const channels = h => h.slice(1).match(/../g).map(x => parseInt(x, 16));
      const [a, b] = gradient.map(channels);
      for (let n = 0; n <= 20; n++) {
        const bg = '#' + a.map((v, i) => Math.round(v + (b[i] - v) * n / 20).toString(16).padStart(2, '0')).join('');
        assert.ok(contrast(palette.addGlyph, bg) >= 4.5, mode + ':' + bg);
        assert.ok(contrast(bg, colors.surface) >= 3, mode + ': action/surface');
      }
    }
    assert.ok(contrast(colors.secondary, colors.surface) >= 4.5);
    assert.ok(contrast(colors.secondary, palette.secondarySurface) >= 4.5);
  }
});

test('UX10M27: fundos das ações de entrada e cartões preservam cores semânticas', () => {
  for (const [mode, colors] of [['light', lightColors], ['dark', darkColors]]) {
    const palette = visualPalettes[mode];
    for (const bg of [...palette.blueFeature, ...palette.greenFeature, ...palette.redFeature]) {
      assert.ok(contrast(colors.text, bg) >= 4.5);
      assert.ok(contrast(colors.muted, bg) >= 4.5);
    }
    assert.ok(contrast(colors.income, palette.incomeSurface) >= 4.5);
    assert.ok(contrast(colors.expense, palette.expenseSurface) >= 4.5);
    assert.equal(palette.categoryChart[0], colors.primary);
    assert.equal(palette.categoryChart[1], colors.secondary);
  }
});

test('UX10M27: margens compactas ganham espaço em telas estreitas mantendo tipografia e alvos', () => {
  const { screenHorizontalPadding } = require('../src/presentation/theme/designTokens');
  const { entryOptionColumns, addTabVisual } = require('../src/presentation/models/entryPresentation');
  assert.equal(screenHorizontalPadding(320), 12);
  assert.equal(screenHorizontalPadding(360), 12);
  assert.equal(screenHorizontalPadding(400), 16);
  assert.equal(screenHorizontalPadding(NaN), 16);
  assert.equal(entryOptionColumns(360 - 2 * screenHorizontalPadding(360), 1, 2, 152), 2);
  assert.equal(entryOptionColumns(320 - 2 * screenHorizontalPadding(320), 1, 2, 152), 1);
  assert.equal(entryOptionColumns(360 - 2 * screenHorizontalPadding(360), 1.5, 2, 152), 1);
  assert.equal(addTabVisual.diameter, 56);
  assert.equal(addTabVisual.touchSize, 60);
  assert.ok(designTokens.typography.body.fontSize >= 15);
  assert.ok(designTokens.typography.caption.fontSize >= 13);
});

test('UX10M28: duas ondas decorativas sobrepostas preservam contraste do cartão de saldo', () => {
  const channels = hex => hex.slice(1, 7).match(/../g).map(x => parseInt(x, 16));
  const composite = (base, overlay) => {
    const alpha = parseInt(overlay.slice(7), 16) / 255;
    return '#' + channels(overlay).map((v, i) =>
      Math.round(v * alpha + channels(base)[i] * (1 - alpha)).toString(16).padStart(2, '0')
    ).join('');
  };
  const samples = gradient => gradient.slice(0, -1).flatMap((start, index) => {
    const a = start.slice(1).match(/../g).map(x => parseInt(x, 16));
    const b = gradient[index + 1].slice(1).match(/../g).map(x => parseInt(x, 16));
    return Array.from({ length: 8 }, (_, step) => '#' + a.map((v, i) =>
      Math.round(v + (b[i] - v) * step / 8).toString(16).padStart(2, '0')
    ).join(''));
  }).concat(gradient.at(-1));
  for (const [mode, colors] of [['light', lightColors], ['dark', darkColors]]) {
    const { heroGradient, heroWave, heroWaveAccent } = visualPalettes[mode];
    const outer = ['#00000000', ...samples(heroWave)];
    const inner = ['#00000000', ...samples(heroWaveAccent)];
    for (const base of samples(heroGradient)) {
      for (const first of outer) for (const second of inner) {
        const bg = composite(composite(base, first), second);
        for (const text of ['text', 'muted', 'primary', 'income', 'expense', 'warning']) {
          assert.ok(contrast(colors[text], bg) >= 4.5, mode + ':' + text + '/' + bg);
        }
      }
    }
  }
});

test('UX10M28: despesas e receitas têm degradês semânticos e ondas distintas', () => {
  const rgb = hex => hex.slice(1, 7).match(/../g).map(x => parseInt(x, 16));
  for (const mode of ['light', 'dark']) {
    const { redFeature, greenFeature, blueFeature, heroWave, heroWaveAccent } = visualPalettes[mode];
    assert.notDeepEqual(redFeature, blueFeature);
    assert.notDeepEqual(redFeature, greenFeature);
    assert.equal(redFeature.at(-1), greenFeature.at(-1));
    const [r, g, b] = rgb(redFeature[0]);
    assert.ok(r > g && r > b, mode + ': despesa');
    const [red, green, blue] = rgb(greenFeature[0]);
    assert.ok(green > red && green > blue, mode + ': receita');
    assert.notDeepEqual(heroWave, heroWaveAccent);
    for (const stop of [...heroWave, ...heroWaveAccent]) {
      assert.ok(parseInt(stop.slice(7), 16) >= 0xA0, mode + ': onda pouco visível');
    }
  }
});

test('UX10M29: arcos decorativos preservam o controle de privacidade à direita', () => {
  const ui = fs.readFileSync(require.resolve('../src/presentation/components/HomeOverview.tsx'), 'utf8');
  assert.match(ui, /<View pointerEvents="none" accessible=\{false\} importantForAccessibility="no-hide-descendants" style=\{styles\.decoration\}>/);
  assert.match(ui, /colors=\{theme\.visual\.heroWave\} style=\{\[styles\.arc, styles\.outerArc\]\}/);
  assert.match(ui, /colors=\{theme\.visual\.heroWaveAccent\} style=\{\[styles\.arc, styles\.innerArc\]\}/);
  assert.match(ui, /outerArc: \{[^}]*width: 198, height: 198, borderRadius: 99,[^}]*scaleY: 174 \/ 198/);
  assert.match(ui, /innerArc: \{[^}]*width: 176, height: 176, borderRadius: 88,[^}]*scaleY: 142 \/ 176/);
  assert.match(ui, /balanceLabel: \{[^}]*flex: 1, minWidth: 0/);
  assert.match(ui, /<Pressable[^>]*onPress=\{onToggle\} style=\{styles\.eye\}>/);
  assert.match(ui, /eye: \{ minWidth: 44, minHeight: 44,/);
});
