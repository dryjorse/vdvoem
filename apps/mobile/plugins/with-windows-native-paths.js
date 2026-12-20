/**
 * Сборка C++ (CMake + ninja) на Windows из любой папки.
 *
 * Проблема: ninja из CMake 3.22.1 в Android SDK не умеет пути длиннее 260 символов,
 * даже с включённым LongPathsEnabled. Пути объектных файлов складываются из папки
 * сборки (android/app/.cxx/...) и полного пути к исходнику в node_modules
 * (CMakeFiles/<target>.dir/C_/путь/к/проекту/node_modules/...), поэтому чем глубже
 * лежит проект, тем вернее падает сборка: «ninja: error: mkdir(...): No such file».
 *
 * Что делаем, только на Windows (на Linux/macOS и в CI сборка не меняется):
 * 1. Папку сборки CMake (.cxx) каждого Android-модуля переносим в короткую
 *    <диск>:\.cxx\<хеш пути модуля>, так её длина не зависит от того, где проект.
 * 2. CMAKE_OBJECT_PATH_MAX=230: если путь объектного файла всё равно длиннее,
 *    CMake сам заменяет начало пути на md5-хеш (штатная возможность CMake).
 *
 * ГДЕ стоит блок — важно. В android/build.gradle есть
 *   apply plugin: "com.facebook.react.rootproject"
 * Этот плагин вызывает subproject.evaluationDependsOn(":app"), то есть :app целиком
 * вычисляется прямо в момент этой строки, и AGP после этого запрещает менять
 * buildStagingDirectory («It is too late to set buildStagingDirectory»). Поэтому блок
 * вставляется ДО строк apply plugin: подписка pluginManager.withPlugin срабатывает
 * в момент, когда модуль сам применяет com.android.application/library, то есть
 * во время вычисления его build.gradle, до того как AGP прочитает настройки.
 * На случай, если модуль всё же уже вычислен, установка обёрнута в try/catch:
 * плагин может лишь не сработать с предупреждением, но не уронить сборку.
 *
 * Плагин правит android/build.gradle, поэтому переживает expo prebuild --clean.
 */
const { withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// @vdvoem/windows-native-paths';

const BLOCK = `${MARKER}: короткие пути для CMake/ninja на Windows (см. apps/mobile/plugins/with-windows-native-paths.js)
// Должен стоять ДО apply plugin: "com.facebook.react.rootproject", иначе :app уже вычислен.
if (System.getProperty('os.name').toLowerCase().contains('windows')) {
  def vdvoemCxxRoot = new File((System.getenv('SystemDrive') ?: 'C:') + '\\\\.cxx')
  if (vdvoemCxxRoot.isDirectory() || vdvoemCxxRoot.mkdirs()) {
    allprojects { p ->
      ['com.android.application', 'com.android.library'].each { id ->
        p.pluginManager.withPlugin(id) {
          def hash = Integer.toHexString(p.projectDir.canonicalPath.toLowerCase().hashCode())
          try {
            p.android.externalNativeBuild.cmake.buildStagingDirectory = new File(vdvoemCxxRoot, hash)
            p.android.defaultConfig.externalNativeBuild.cmake.arguments('-DCMAKE_OBJECT_PATH_MAX=230')
          } catch (Exception e) {
            p.logger.warn("vdvoem: короткий путь для C++ в \${p.path} не задан: \${e.message}")
          }
        }
      }
    }
  } else {
    logger.warn("vdvoem: не удалось создать \${vdvoemCxxRoot}, C++ собирается в папке проекта")
  }
}

`;

// Первая строка, перед которой ставим блок: самый ранний apply plugin в корневом файле.
const ANCHOR = /^apply plugin:.*$/m;

function addBlock(contents) {
  if (contents.includes(MARKER)) return contents;
  const match = ANCHOR.exec(contents);
  if (!match) {
    throw new Error(
      'with-windows-native-paths: в android/build.gradle не найдено "apply plugin:", ' +
        'некуда вставить блок (шаблон Expo изменился, плагин нужно обновить)',
    );
  }
  return contents.slice(0, match.index) + BLOCK + contents.slice(match.index);
}

module.exports = function withWindowsNativePaths(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('with-windows-native-paths: ожидался android/build.gradle на Groovy');
    }
    cfg.modResults.contents = addBlock(cfg.modResults.contents);
    return cfg;
  });
};

module.exports.addBlock = addBlock;
