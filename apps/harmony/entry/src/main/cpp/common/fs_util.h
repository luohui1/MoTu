// 文件工具：UTF-8 路径读文件 / 列目录（鸿蒙走 POSIX，Windows 本地测试走 std::filesystem 宽字符路径）。
#ifndef MOTU_FS_UTIL_H
#define MOTU_FS_UTIL_H

#include <algorithm>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

#ifdef _WIN32
#include <filesystem>
#else
#include <dirent.h>
#include <sys/stat.h>
#endif

namespace motu {

inline bool readTextFile(const std::string &utf8Path, std::string &out)
{
#ifdef _WIN32
    std::ifstream in;
    try {
        in.open(std::filesystem::u8path(utf8Path), std::ios::binary);
    } catch (...) {
        return false;  // 非法 UTF-8 路径
    }
#else
    std::ifstream in(utf8Path, std::ios::binary);
#endif
    if (!in) {
        return false;
    }
    std::ostringstream ss;
    ss << in.rdbuf();
    out = ss.str();
    // 去掉 UTF-8 BOM
    if (out.size() >= 3 && static_cast<unsigned char>(out[0]) == 0xEF && static_cast<unsigned char>(out[1]) == 0xBB &&
        static_cast<unsigned char>(out[2]) == 0xBF) {
        out.erase(0, 3);
    }
    return true;
}

/** 列出目录下指定后缀的文件名（不含路径），按名字排序 */
inline std::vector<std::string> listFiles(const std::string &utf8Dir, const std::string &suffix)
{
    std::vector<std::string> names;
#ifdef _WIN32
    try {
        std::error_code ec;
        for (const auto &ent : std::filesystem::directory_iterator(std::filesystem::u8path(utf8Dir), ec)) {
            if (!ent.is_regular_file()) {
                continue;
            }
            std::string name = ent.path().filename().u8string();
            if (name.size() >= suffix.size() && name.compare(name.size() - suffix.size(), suffix.size(), suffix) == 0) {
                names.push_back(name);
            }
        }
    } catch (...) {
        names.clear();
    }
#else
    DIR *dir = opendir(utf8Dir.c_str());
    if (dir == nullptr) {
        return names;
    }
    while (dirent *ent = readdir(dir)) {
        std::string name = ent->d_name;
        if (name == "." || name == "..") {
            continue;
        }
        if (name.size() >= suffix.size() && name.compare(name.size() - suffix.size(), suffix.size(), suffix) == 0) {
            names.push_back(name);
        }
    }
    closedir(dir);
#endif
    std::sort(names.begin(), names.end());
    return names;
}

}  // namespace motu

#endif  // MOTU_FS_UTIL_H
