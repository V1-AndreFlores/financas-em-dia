import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetch } from 'expo/fetch';
import { downloadMcmvRules } from './mcmvRulesDownload';
import { createMcmvRulesService, MCMV_CACHE_KEY } from './mcmvRulesService';

// No automatic network call at import or application startup. The future simulator
// calls getLocal() and refresh() when opened, with force only on explicit refresh.
export const mcmvRulesClient = createMcmvRulesService({
  readCache: () => AsyncStorage.getItem(MCMV_CACHE_KEY),
  writeCache: text => AsyncStorage.setItem(MCMV_CACHE_KEY, text),
  download: () => downloadMcmvRules(fetch),
});
