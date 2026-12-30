package dev.vmark.license;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Minimal JSON reader used by the SDK so it has no runtime dependencies.
 * It supports the subset needed by licence payloads and shared test vectors.
 */
final class Json {
    private final String text;
    private int index;

    private Json(String text) {
        this.text = text;
    }

    static Object parse(String text) {
        Json parser = new Json(text);
        parser.skipWhitespace();
        Object value = parser.readValue();
        parser.skipWhitespace();
        if (parser.index != text.length()) {
            throw new IllegalArgumentException("trailing json content");
        }
        return value;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> object(Object value) {
        if (!(value instanceof Map)) {
            throw new IllegalArgumentException("expected json object");
        }
        return (Map<String, Object>) value;
    }

    @SuppressWarnings("unchecked")
    static List<Object> array(Object value) {
        if (!(value instanceof List)) {
            throw new IllegalArgumentException("expected json array");
        }
        return (List<Object>) value;
    }

    static String string(Object value) {
        if (!(value instanceof String)) {
            throw new IllegalArgumentException("expected json string");
        }
        return (String) value;
    }

    static String optionalString(Object value) {
        if (value == null) {
            return null;
        }
        return string(value);
    }

    static long number(Object value) {
        if (!(value instanceof Number)) {
            throw new IllegalArgumentException("expected json number");
        }
        return ((Number) value).longValue();
    }

    private Object readValue() {
        char current = peek();
        if (current == '{') {
            return readObject();
        }
        if (current == '[') {
            return readArray();
        }
        if (current == '"') {
            return readString();
        }
        if (current == 't') {
            expect("true");
            return Boolean.TRUE;
        }
        if (current == 'f') {
            expect("false");
            return Boolean.FALSE;
        }
        if (current == 'n') {
            expect("null");
            return null;
        }
        return readNumber();
    }

    private Map<String, Object> readObject() {
        Map<String, Object> result = new LinkedHashMap<>();
        index += 1;
        skipWhitespace();
        if (peek() == '}') {
            index += 1;
            return result;
        }
        while (true) {
            skipWhitespace();
            String key = readString();
            skipWhitespace();
            if (peek() != ':') {
                throw error("expected ':'");
            }
            index += 1;
            skipWhitespace();
            result.put(key, readValue());
            skipWhitespace();
            char next = peek();
            if (next == ',') {
                index += 1;
                continue;
            }
            if (next == '}') {
                index += 1;
                return result;
            }
            throw error("expected ',' or '}'");
        }
    }

    private List<Object> readArray() {
        List<Object> result = new ArrayList<>();
        index += 1;
        skipWhitespace();
        if (peek() == ']') {
            index += 1;
            return result;
        }
        while (true) {
            skipWhitespace();
            result.add(readValue());
            skipWhitespace();
            char next = peek();
            if (next == ',') {
                index += 1;
                continue;
            }
            if (next == ']') {
                index += 1;
                return result;
            }
            throw error("expected ',' or ']'");
        }
    }

    private String readString() {
        if (peek() != '"') {
            throw error("expected string");
        }
        index += 1;
        StringBuilder builder = new StringBuilder();
        while (true) {
            char current = peek();
            index += 1;
            if (current == '"') {
                return builder.toString();
            }
            if (current != '\\') {
                builder.append(current);
                continue;
            }
            char escape = peek();
            index += 1;
            switch (escape) {
                case '"':
                    builder.append('"');
                    break;
                case '\\':
                    builder.append('\\');
                    break;
                case '/':
                    builder.append('/');
                    break;
                case 'b':
                    builder.append('\b');
                    break;
                case 'f':
                    builder.append('\f');
                    break;
                case 'n':
                    builder.append('\n');
                    break;
                case 'r':
                    builder.append('\r');
                    break;
                case 't':
                    builder.append('\t');
                    break;
                case 'u':
                    if (index + 4 > text.length()) {
                        throw error("bad unicode escape");
                    }
                    builder.append((char) Integer.parseInt(text.substring(index, index + 4), 16));
                    index += 4;
                    break;
                default:
                    throw error("bad escape");
            }
        }
    }

    private Object readNumber() {
        int start = index;
        if (peek() == '-') {
            index += 1;
        }
        while (index < text.length() && Character.isDigit(text.charAt(index))) {
            index += 1;
        }
        if (index < text.length() && text.charAt(index) == '.') {
            index += 1;
            while (index < text.length() && Character.isDigit(text.charAt(index))) {
                index += 1;
            }
        }
        if (index < text.length() && (text.charAt(index) == 'e' || text.charAt(index) == 'E')) {
            index += 1;
            if (index < text.length() && (text.charAt(index) == '+' || text.charAt(index) == '-')) {
                index += 1;
            }
            while (index < text.length() && Character.isDigit(text.charAt(index))) {
                index += 1;
            }
        }
        if (start == index) {
            throw error("expected value");
        }
        return Double.parseDouble(text.substring(start, index));
    }

    private void expect(String literal) {
        if (!text.startsWith(literal, index)) {
            throw error("expected " + literal);
        }
        index += literal.length();
    }

    private void skipWhitespace() {
        while (index < text.length() && Character.isWhitespace(text.charAt(index))) {
            index += 1;
        }
    }

    private char peek() {
        if (index >= text.length()) {
            throw error("unexpected end of json");
        }
        return text.charAt(index);
    }

    private IllegalArgumentException error(String message) {
        return new IllegalArgumentException(message + " at " + index);
    }
}
