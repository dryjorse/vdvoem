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
 * Плагин дописывает блок в android/build.gradle, поэтому переживает expo prebuild.
 */
const { withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// @vdvoem/windows-native-paths';

const BLOCK = `
${MARKER}: короткие пути для CMake/ninja на Windows (см. apps/mobile/plugins/with-windows-native-paths.js)
if (System.getProperty('os.name').toLowerCase().contains('windows')) {
  def cxxRoot = new File((System.getenv('SystemDrive') ?: 'C:') + '\\\\.cxx')
  if (cxxRoot.isDirectory() || cxxRoot.mkdirs()) {
    allprojects { p ->
      ['com.android.application', 'com.android.library'].each { id ->
        p.pluginManager.withPlugin(id) {
          def hash = Integer.toHexString(p.projectDir.canonicalPath.toLowerCase().hashCode())
          p.android.externalNativeBuild.cmake.buildStagingDirectory = new File(cxxRoot, hash)
          p.android.defaultConfig.externalNativeBuild.cmake.arguments('-DCMAKE_OBJECT_PATH_MAX=230')
        }
      }
    }
  } else {
    logger.warn("vdvoem: не удалось создать \${cxxRoot}, C++ собирается в папке проекта")
  }
}
`;

module.exports = function withWindowsNativePaths(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('with-windows-native-paths: ожидался android/build.gradle на Groovy');
    }
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents += BLOCK;
    }
    return cfg;
  });
};
