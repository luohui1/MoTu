// 极简 JSON（只给 C++ 桩与兼容翻译层用；Rust 引擎自己用 serde）。
// 支持 null / bool / number / string（含 \uXXXX 与代理对）/ array / object；不做严格校验。
#ifndef MOTU_MINI_JSON_H
#define MOTU_MINI_JSON_H

#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <memory>
#include <string>
#include <vector>

namespace motu {

struct Json {
    enum class Type { Null, Bool, Number, String, Array, Object };
    Type type = Type::Null;
    bool b = false;
    double n = 0;
    std::string s;
    std::vector<Json> arr;
    std::vector<std::pair<std::string, Json>> obj;  // 保持键顺序

    bool isNull() const { return type == Type::Null; }
    bool isObject() const { return type == Type::Object; }
    bool isArray() const { return type == Type::Array; }
    bool isString() const { return type == Type::String; }
    bool isNumber() const { return type == Type::Number; }

    const Json *get(const std::string &key) const
    {
        if (type != Type::Object) {
            return nullptr;
        }
        for (const auto &kv : obj) {
            if (kv.first == key) {
                return &kv.second;
            }
        }
        return nullptr;
    }
    std::string str(const std::string &key, const std::string &def = "") const
    {
        const Json *v = get(key);
        return (v != nullptr && v->type == Type::String) ? v->s : def;
    }
    double num(const std::string &key, double def = 0) const
    {
        const Json *v = get(key);
        if (v == nullptr) {
            return def;
        }
        if (v->type == Type::Number) {
            return v->n;
        }
        if (v->type == Type::Bool) {
            return v->b ? 1 : 0;
        }
        return def;
    }
    bool boolean(const std::string &key, bool def = false) const
    {
        const Json *v = get(key);
        if (v == nullptr) {
            return def;
        }
        if (v->type == Type::Bool) {
            return v->b;
        }
        if (v->type == Type::Number) {
            return v->n != 0;
        }
        return def;
    }
    bool has(const std::string &key) const { return get(key) != nullptr; }
};

class JsonParser {
public:
    explicit JsonParser(const std::string &text) : p_(text.c_str()), end_(text.c_str() + text.size()) {}

    bool parse(Json &out)
    {
        skipWs();
        if (!value(out)) {
            return false;
        }
        skipWs();
        return p_ == end_;
    }

private:
    const char *p_;
    const char *end_;

    void skipWs()
    {
        while (p_ < end_ && (*p_ == ' ' || *p_ == '\n' || *p_ == '\r' || *p_ == '\t')) {
            ++p_;
        }
    }
    bool lit(const char *w)
    {
        const char *q = p_;
        while (*w != '\0') {
            if (q >= end_ || *q != *w) {
                return false;
            }
            ++q;
            ++w;
        }
        p_ = q;
        return true;
    }
    static void appendUtf8(std::string &o, uint32_t cp)
    {
        if (cp < 0x80) {
            o += static_cast<char>(cp);
        } else if (cp < 0x800) {
            o += static_cast<char>(0xC0 | (cp >> 6));
            o += static_cast<char>(0x80 | (cp & 0x3F));
        } else if (cp < 0x10000) {
            o += static_cast<char>(0xE0 | (cp >> 12));
            o += static_cast<char>(0x80 | ((cp >> 6) & 0x3F));
            o += static_cast<char>(0x80 | (cp & 0x3F));
        } else {
            o += static_cast<char>(0xF0 | (cp >> 18));
            o += static_cast<char>(0x80 | ((cp >> 12) & 0x3F));
            o += static_cast<char>(0x80 | ((cp >> 6) & 0x3F));
            o += static_cast<char>(0x80 | (cp & 0x3F));
        }
    }
    bool hex4(uint32_t &v)
    {
        if (end_ - p_ < 4) {
            return false;
        }
        v = 0;
        for (int i = 0; i < 4; ++i) {
            char c = *p_++;
            v <<= 4;
            if (c >= '0' && c <= '9') {
                v |= static_cast<uint32_t>(c - '0');
            } else if (c >= 'a' && c <= 'f') {
                v |= static_cast<uint32_t>(c - 'a' + 10);
            } else if (c >= 'A' && c <= 'F') {
                v |= static_cast<uint32_t>(c - 'A' + 10);
            } else {
                return false;
            }
        }
        return true;
    }
    bool string(std::string &o)
    {
        if (p_ >= end_ || *p_ != '"') {
            return false;
        }
        ++p_;
        while (p_ < end_ && *p_ != '"') {
            char c = *p_++;
            if (c != '\\') {
                o += c;
                continue;
            }
            if (p_ >= end_) {
                return false;
            }
            char e = *p_++;
            switch (e) {
                case 'n': o += '\n'; break;
                case 't': o += '\t'; break;
                case 'r': o += '\r'; break;
                case 'b': o += '\b'; break;
                case 'f': o += '\f'; break;
                case 'u': {
                    uint32_t cp = 0;
                    if (!hex4(cp)) {
                        return false;
                    }
                    if (cp >= 0xD800 && cp <= 0xDBFF && end_ - p_ >= 6 && p_[0] == '\\' && p_[1] == 'u') {
                        p_ += 2;
                        uint32_t lo = 0;
                        if (!hex4(lo)) {
                            return false;
                        }
                        cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
                    }
                    appendUtf8(o, cp);
                    break;
                }
                default: o += e; break;
            }
        }
        if (p_ >= end_) {
            return false;
        }
        ++p_;
        return true;
    }
    bool value(Json &v)
    {
        skipWs();
        if (p_ >= end_) {
            return false;
        }
        char c = *p_;
        if (c == '{') {
            ++p_;
            v.type = Json::Type::Object;
            skipWs();
            if (p_ < end_ && *p_ == '}') {
                ++p_;
                return true;
            }
            while (true) {
                skipWs();
                std::string key;
                if (!string(key)) {
                    return false;
                }
                skipWs();
                if (p_ >= end_ || *p_ != ':') {
                    return false;
                }
                ++p_;
                Json child;
                if (!value(child)) {
                    return false;
                }
                v.obj.emplace_back(std::move(key), std::move(child));
                skipWs();
                if (p_ < end_ && *p_ == ',') {
                    ++p_;
                    continue;
                }
                if (p_ < end_ && *p_ == '}') {
                    ++p_;
                    return true;
                }
                return false;
            }
        }
        if (c == '[') {
            ++p_;
            v.type = Json::Type::Array;
            skipWs();
            if (p_ < end_ && *p_ == ']') {
                ++p_;
                return true;
            }
            while (true) {
                Json child;
                if (!value(child)) {
                    return false;
                }
                v.arr.push_back(std::move(child));
                skipWs();
                if (p_ < end_ && *p_ == ',') {
                    ++p_;
                    continue;
                }
                if (p_ < end_ && *p_ == ']') {
                    ++p_;
                    return true;
                }
                return false;
            }
        }
        if (c == '"') {
            v.type = Json::Type::String;
            return string(v.s);
        }
        if (lit("true")) {
            v.type = Json::Type::Bool;
            v.b = true;
            return true;
        }
        if (lit("false")) {
            v.type = Json::Type::Bool;
            v.b = false;
            return true;
        }
        if (lit("null")) {
            v.type = Json::Type::Null;
            return true;
        }
        char *numEnd = nullptr;
        std::string tmp(p_, static_cast<size_t>(std::min<ptrdiff_t>(end_ - p_, 64)));
        double d = std::strtod(tmp.c_str(), &numEnd);
        if (numEnd == tmp.c_str()) {
            return false;
        }
        p_ += (numEnd - tmp.c_str());
        v.type = Json::Type::Number;
        v.n = d;
        return true;
    }
};

inline bool parseJson(const std::string &text, Json &out)
{
    JsonParser p(text);
    return p.parse(out);
}

/** JSON 字符串转义（含引号） */
inline std::string jsonQuote(const std::string &s)
{
    std::string o = "\"";
    for (unsigned char c : s) {
        switch (c) {
            case '"': o += "\\\""; break;
            case '\\': o += "\\\\"; break;
            case '\n': o += "\\n"; break;
            case '\r': o += "\\r"; break;
            case '\t': o += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    snprintf(buf, sizeof(buf), "\\u%04x", c);
                    o += buf;
                } else {
                    o += static_cast<char>(c);
                }
        }
    }
    o += "\"";
    return o;
}

}  // namespace motu

#endif  // MOTU_MINI_JSON_H
