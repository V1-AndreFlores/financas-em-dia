import type { AppSnapshot } from '../entities/AppSnapshot';
import type { Category, CategoryType } from '../entities/Category';
import { categoryTypesOverlap, defaultCategories, normalizedCategoryName } from './categoryCatalog';
import { supportsCategoryType, validateCategoryHierarchy } from './categoryHierarchy';

export const SUBCATEGORY_CATALOG_REVISION = 2;
/** IDs are fixed independently of translated or personalized labels. Append only in later revisions. */
const definitions: Record<string, readonly [string, string][]> = {
  food: [['market','Supermercado'],['produce','Feira e hortifruti'],['bakery','Padaria'],['butcher','Açougue'],['restaurants','Restaurantes'],['snacks','Lanches'],['delivery','Delivery']],
  home: [['rent','Aluguel'],['condo','Condomínio'],['property-tax','IPTU'],['mortgage','Financiamento imobiliário'],['electricity','Energia elétrica'],['water','Água e esgoto'],['gas','Gás'],['internet','Internet'],['landline','Telefone fixo'],['maintenance','Manutenção e reformas'],['domestic','Serviços domésticos'],['furniture','Móveis e eletrodomésticos']],
  transport: [['fuel','Combustível'],['public','Transporte público'],['ride','Uber e táxi'],['parking','Estacionamento'],['toll','Pedágio'],['maintenance','Manutenção veicular'],['insurance','Seguro veicular'],['ipva','IPVA'],['licensing','Licenciamento'],['fines','Multas'],['loan','Financiamento de veículo']],
  health: [['pharmacy','Farmácia'],['appointments','Consultas médicas'],['exams','Exames'],['health-plan','Plano de saúde'],['dental-plan','Plano odontológico'],['dentist','Dentista'],['psychology','Psicologia'],['physiotherapy','Fisioterapia'],['treatments','Tratamentos e terapias']],
  education: [['school','Mensalidade escolar'],['college','Faculdade'],['courses','Cursos'],['supplies','Material escolar'],['books','Livros'],['uniform','Uniforme escolar'],['transport','Transporte escolar'],['languages','Idiomas']],
  leisure: [['cinema','Cinema'],['events','Shows e eventos'],['games','Jogos eletrônicos'],['outings','Passeios'],['parties','Festas'],['hobbies','Hobbies'],['clubs','Clubes e associações']],
  subscriptions: [['video','Streaming de vídeo'],['music','Streaming de música'],['tv','TV por assinatura'],['mobile','Telefonia móvel'],['software','Softwares'],['ai','Inteligência artificial'],['cloud','Armazenamento em nuvem'],['digital','Assinaturas digitais']],
  shopping: [['clothes','Roupas'],['shoes','Calçados'],['electronics','Eletrônicos'],['computing','Informática'],['accessories','Acessórios'],['housewares','Utensílios domésticos']],
  banking: [['fees','Tarifas bancárias'],['packages','Pacotes de serviços bancários'],['card-fee','Anuidade de cartão'],['overdraft-interest','Juros do limite de conta'],['card-interest','Juros de cartão'],['loan-interest','Juros de empréstimos'],['iof','IOF'],['charges','Multas e encargos financeiros']],
  loans: [['personal','Empréstimo pessoal'],['payroll','Empréstimo consignado'],['agreements','Acordos e renegociações'],['settlement','Quitação de dívidas'],['financing','Financiamentos diversos']],
  'personal-care': [['barber','Barbearia'],['salon','Salão de beleza'],['hygiene','Higiene pessoal'],['cosmetics','Cosméticos'],['aesthetics','Estética'],['gym','Academia'],['supplements','Suplementos']],
  family: [['allowance','Mesada'],['daycare','Creche'],['babysitter','Babá'],['toys','Brinquedos'],['support','Pensão alimentícia'],['aid','Auxílio familiar'],['elderly','Cuidados com idosos']],
  pets: [['food','Ração'],['vet','Veterinário'],['medicine','Medicamentos'],['vaccines','Vacinas'],['grooming','Banho e tosa'],['accessories','Acessórios'],['health-plan','Plano de saúde animal']],
  taxes: [['income-tax','Imposto de renda'],['mei','DAS/MEI'],['fees','Taxas governamentais'],['documents','Documentação pessoal'],['notary','Cartório'],['accounting','Serviços contábeis']],
  insurance: [['life','Seguro de vida'],['home','Seguro residencial'],['electronics','Seguro de eletrônicos'],['travel','Seguro viagem'],['risk-pension','Previdência privada de risco']],
  travel: [['flights','Passagens aéreas'],['lodging','Hospedagem'],['food','Alimentação em viagem'],['car','Locação de veículos'],['tours','Passeios turísticos'],['luggage','Bagagens']],
  professional: [['equipment','Equipamentos de trabalho'],['certificates','Certificações'],['licenses','Licenças profissionais'],['office','Escritório'],['coworking','Coworking'],['services','Serviços especializados']],
  gifts: [['gifts','Presentes'],['donations','Doações'],['religious','Contribuições religiosas'],['campaigns','Campanhas solidárias']],
  salary: [['advance','Adiantamento salarial'],['monthly','Pagamento mensal'],['overtime','Horas extras'],['commissions','Comissões'],['gratuities','Gratificações'],['bonuses','Bonificações']],
  'extra-income': [['thirteenth','Décimo terceiro salário'],['vacation','Férias'],['plr','PLR'],['prizes','Prêmios'],['allowance','Abono salarial'],['occasional','Rendimentos eventuais'],['overtime','Horas extras'],['bonus','Bonificações'],['commission','Comissões']],
  refund: [['business','Reembolso empresarial'],['cashback','Cashback'],['tax','Restituição de imposto de renda'],['expenses','Restituição de despesas']],
  'self-employed': [['services','Prestação de serviços'],['freelance','Freelance'],['consulting','Consultoria'],['fees','Honorários'],['commissions','Comissões']],
  retirement: [['retirement','Aposentadoria'],['death-pension','Pensão por morte'],['support','Pensão alimentícia'],['private','Previdência privada']],
  'government-benefits': [['unemployment','Seguro-desemprego'],['assistance','Benefícios assistenciais'],['aid','Auxílios governamentais']],
  'investment-income': [['investments','Rendimentos de aplicações'],['dividends','Dividendos'],['jcp','Juros sobre capital próprio'],['savings','Rendimentos de poupança']],
  'property-income': [['rent','Aluguel de imóveis'],['lease','Arrendamentos'],['other','Outras rendas patrimoniais']],
  sales: [['products','Venda de produtos'],['electronics','Venda de eletrônicos'],['personal','Venda de bens pessoais'],['vehicles','Venda de veículos']],
  'other-income': [['gifts','Presentes em dinheiro'],['family','Auxílio familiar'],['donations','Doações recebidas'],['misc','Receitas diversas']],
  other: [['misc','Despesas diversas'],['unclassified','Despesas não classificadas']],
};

/** Add only under an existing root (including an equivalent personalized root); never resurrect a root. */
export function addMissingSubcategories(current: Category[], onlyNew = false): Category[] {
  const result = [...current];
  for (const root of defaultCategories()) {
    const parent = current.find(c => c.id === root.id && !c.parentId) ?? current.find(c => !c.parentId && supportsCategoryType(c.type, root.type) && normalizedCategoryName(c.name) === normalizedCategoryName(root.name));
    if (!parent || !supportsCategoryType(parent.type, root.type)) continue;
    const key = root.id.slice('category-'.length);
    const type: CategoryType = root.type === 'both' ? 'expense' : root.type;
    const items = definitions[key] ?? [];
    for (const [slug, name] of items) {
      if (onlyNew && (key !== 'extra-income' || !['overtime','bonus','commission'].includes(slug))) continue;
      const id = `subcategory-${key}-${slug}`;
      if (result.some(c => c.id === id || (c.parentId === parent.id && categoryTypesOverlap(c.type,type) && normalizedCategoryName(c.name) === normalizedCategoryName(name)))) continue;
      result.push({ id, name, parentId: parent.id, type, isActive: parent.isActive, isDefault: true, createdAt: root.createdAt });
    }
  }
  validateCategoryHierarchy(result);
  return result.length === current.length ? current : result;
}

export function upgradeSubcategoryCatalog(snapshot: AppSnapshot): AppSnapshot {
  validateCategoryHierarchy(snapshot.categories);
  if (snapshot.settings.subcategoryCatalogRevision === SUBCATEGORY_CATALOG_REVISION) return snapshot;
  return { ...snapshot, categories: addMissingSubcategories(snapshot.categories, snapshot.settings.subcategoryCatalogRevision === 1), settings: { ...snapshot.settings, subcategoryCatalogRevision: SUBCATEGORY_CATALOG_REVISION } };
}
